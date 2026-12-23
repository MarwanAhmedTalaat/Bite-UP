const Notification = require("./notification.model");

exports.createNotification = async data => {
    const [notification] = await Notification.create([data]);
    return notification;
};

exports.listNotifications = async (filter, { skip = 0, limit = 20 } = {}) => {
    return Notification.find(filter)
        .sort({ createdAt: -1, _id: -1 })
        .skip(skip)
        .limit(limit)
        .lean();
};

exports.countNotifications = async (filter = {}) => {
    return Notification.countDocuments(filter);
};

exports.getNotification = async filter => {
    return Notification.findOne(filter).lean();
};

exports.markNotificationRead = async filter => {
    return Notification.findOneAndUpdate(
        filter,
        { $set: { isRead: true, readAt: new Date() } },
        { returnDocument: "after" }
    ).lean();
};

exports.markAllNotificationsRead = async filter => {
    return Notification.updateMany(
        filter,
        { $set: { isRead: true, readAt: new Date() } }
    );
};
