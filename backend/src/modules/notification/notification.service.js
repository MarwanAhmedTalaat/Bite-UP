const { EventEmitter } = require("events");
const mongoose = require("mongoose");

const notificationRepo = require("./notification.repository");
const AppError = require("../../core/utils/AppError");
const {
    notificationListQuerySchema,
    notificationIdParamSchema,
    createNotificationSchema,
} = require("./notification.validation");

const parse = (schema, payload, message) => {
    const parsed = schema.safeParse(payload);
    if (!parsed.success) {
        throw new AppError(400, message);
    }

    return parsed.data;
};

const ttlDays = Number.parseInt(process.env.NOTIFICATION_TTL_DAYS || "", 10);
const ttlMs =
    Number.isInteger(ttlDays) && ttlDays > 0
        ? ttlDays * 24 * 60 * 60 * 1000
        : 0;

const notificationEvents = new EventEmitter();

const toNotificationView = notification => ({
    _id: notification._id,
    type: notification.type,
    title: notification.title,
    message: notification.message,
    refType: notification.refType ?? null,
    refId: notification.refId ?? null,
    isRead: Boolean(notification.isRead),
    readAt: notification.readAt ?? null,
    createdAt: notification.createdAt,
});

const createNotification = async payload => {
    const data = parse(
        createNotificationSchema,
        payload,
        "Invalid notification payload"
    );

    const notification = await notificationRepo.createNotification({
        ...data,
        recipientUserId: new mongoose.Types.ObjectId(data.recipientUserId),
        ...(data.refType && {
            refId: new mongoose.Types.ObjectId(data.refId),
        }),
        ...(ttlMs > 0 && { expiresAt: new Date(Date.now() + ttlMs) }),
    });

    return toNotificationView(notification);
};

notificationEvents.on("notification", payload => {
    createNotification(payload).catch(error => {
        console.error("Notification delivery failed", error.message);
    });
});

const emitNotification = payload => {
    try {
        notificationEvents.emit("notification", payload);
    } catch (error) {
        console.error("Notification delivery failed", error.message);
    }
};

const listNotifications = async (userId, query) => {
    const { page, limit, unreadOnly } = parse(
        notificationListQuerySchema,
        query,
        "Invalid notification filters"
    );
    const ownerFilter = { recipientUserId: userId };
    const filter = unreadOnly ? { ...ownerFilter, isRead: false } : ownerFilter;

    const [notifications, total, unreadCount] = await Promise.all([
        notificationRepo.listNotifications(filter, {
            skip: (page - 1) * limit,
            limit,
        }),
        notificationRepo.countNotifications(filter),
        notificationRepo.countNotifications({ ...ownerFilter, isRead: false }),
    ]);

    return {
        notifications: notifications.map(toNotificationView),
        pagination: { page, limit, total },
        unreadCount,
    };
};

const assertNotificationId = notificationId => {
    return parse(
        notificationIdParamSchema,
        { id: notificationId },
        "Invalid notification id"
    ).id;
};

const markNotificationRead = async (notificationId, userId) => {
    const id = assertNotificationId(notificationId);
    const ownerFilter = { _id: id, recipientUserId: userId };

    const updated = await notificationRepo.markNotificationRead({
        ...ownerFilter,
        isRead: false,
    });
    if (updated) return toNotificationView(updated);

    const existing = await notificationRepo.getNotification(ownerFilter);
    if (!existing) throw new AppError(404, "Notification not found");

    return toNotificationView(existing);
};

const markAllNotificationsRead = async userId => {
    const result = await notificationRepo.markAllNotificationsRead({
        recipientUserId: userId,
        isRead: false,
    });

    return {
        modifiedCount: result?.modifiedCount ?? 0,
        unreadCount: 0,
    };
};

module.exports = {
    notificationEvents,
    emitNotification,
    createNotification,
    listNotifications,
    markNotificationRead,
    markAllNotificationsRead,
};
