jest.mock(
    "../../../../src/modules/notification/notification.repository",
    () => ({
        createNotification: jest.fn(),
        listNotifications: jest.fn(),
        countNotifications: jest.fn(),
        getNotification: jest.fn(),
        markNotificationRead: jest.fn(),
        markAllNotificationsRead: jest.fn(),
    })
);

const mongoose = require("mongoose");
const notificationRepo = require(
    "../../../../src/modules/notification/notification.repository"
);
const service = require(
    "../../../../src/modules/notification/notification.service"
);

describe("Notification Service", () => {
    const recipientId = new mongoose.Types.ObjectId();
    const otherUserId = new mongoose.Types.ObjectId();
    const notificationId = new mongoose.Types.ObjectId();
    const refId = new mongoose.Types.ObjectId();
    const now = new Date("2026-06-01T12:00:00.000Z");

    const makeNotification = (overrides = {}) => ({
        _id: notificationId,
        recipientUserId: recipientId,
        type: "order_status_changed",
        title: "Order status updated",
        message: "Your order is now ready.",
        refType: "order",
        refId,
        isRead: false,
        readAt: null,
        createdAt: now,
        ...overrides,
    });

    const flushEvents = () => new Promise(resolve => setImmediate(resolve));

    beforeEach(() => {
        jest.clearAllMocks();
        notificationRepo.createNotification.mockImplementation(async data => ({
            _id: notificationId,
            createdAt: now,
            ...data,
        }));
    });

    describe("createNotification", () => {
        it("should validate and persist a notification with object ids", async () => {
            const result = await service.createNotification({
                recipientUserId: recipientId.toString(),
                type: "order_status_changed",
                title: "  Order status updated  ",
                message: "  Your order is now ready.  ",
                refType: "order",
                refId: refId.toString(),
            });

            expect(notificationRepo.createNotification).toHaveBeenCalledWith(
                expect.objectContaining({
                    recipientUserId: recipientId,
                    type: "order_status_changed",
                    title: "Order status updated",
                    message: "Your order is now ready.",
                    refType: "order",
                    refId,
                })
            );
            expect(result).toEqual({
                _id: notificationId,
                type: "order_status_changed",
                title: "Order status updated",
                message: "Your order is now ready.",
                refType: "order",
                refId,
                isRead: false,
                readAt: null,
                createdAt: now,
            });
            expect(result).not.toHaveProperty("recipientUserId");
        });

        it("should reject invalid notification payloads before writing", async () => {
            for (const payload of [
                {},
                {
                    recipientUserId: "bad-id",
                    type: "order_status_changed",
                    title: "Title",
                    message: "Message",
                },
                {
                    recipientUserId: recipientId.toString(),
                    type: "unknown",
                    title: "Title",
                    message: "Message",
                },
                {
                    recipientUserId: recipientId.toString(),
                    type: "order_status_changed",
                    title: "Title",
                    message: "Message",
                    refType: "order",
                },
                {
                    recipientUserId: recipientId.toString(),
                    type: "order_status_changed",
                    title: "Title",
                    message: "Message",
                    extra: true,
                },
            ]) {
                await expect(
                    service.createNotification(payload)
                ).rejects.toMatchObject({
                    status: 400,
                    message: "Invalid notification payload",
                });
            }
            expect(notificationRepo.createNotification).not.toHaveBeenCalled();
        });

        it("should trigger creation through the internal event emitter", async () => {
            service.emitNotification({
                recipientUserId: recipientId.toString(),
                type: "restaurant_approved",
                title: "Restaurant approved",
                message: "Your restaurant is approved.",
                refType: "restaurant",
                refId: refId.toString(),
            });

            await flushEvents();

            expect(notificationRepo.createNotification).toHaveBeenCalledTimes(1);
            expect(notificationRepo.createNotification).toHaveBeenCalledWith(
                expect.objectContaining({
                    recipientUserId: recipientId,
                    type: "restaurant_approved",
                    refId,
                })
            );
        });

        it("should not throw or stop callers when notification delivery fails", async () => {
            const consoleErrorSpy = jest
                .spyOn(console, "error")
                .mockImplementation(() => {});
            notificationRepo.createNotification.mockRejectedValueOnce(
                new Error("database offline")
            );

            expect(() =>
                service.emitNotification({
                    recipientUserId: recipientId.toString(),
                    type: "restaurant_suspended",
                    title: "Restaurant suspended",
                    message: "Your restaurant was suspended.",
                })
            ).not.toThrow();

            await flushEvents();

            expect(consoleErrorSpy).toHaveBeenCalledWith(
                "Notification delivery failed",
                "database offline"
            );

            expect(() => service.emitNotification({ invalid: true })).not.toThrow();
            await flushEvents();
            expect(consoleErrorSpy).toHaveBeenCalledWith(
                "Notification delivery failed",
                "Invalid notification payload"
            );

            consoleErrorSpy.mockRestore();
        });
    });

    describe("listNotifications", () => {
        it("should list only the user's notifications with pagination and unread count", async () => {
            const notification = makeNotification();
            notificationRepo.listNotifications.mockResolvedValue([notification]);
            notificationRepo.countNotifications
                .mockResolvedValueOnce(1)
                .mockResolvedValueOnce(3);

            const result = await service.listNotifications(
                recipientId.toString(),
                { page: "2", limit: "10", unreadOnly: "true" }
            );

            expect(notificationRepo.listNotifications).toHaveBeenCalledWith(
                { recipientUserId: recipientId.toString(), isRead: false },
                { skip: 10, limit: 10 }
            );
            expect(notificationRepo.countNotifications).toHaveBeenNthCalledWith(
                1,
                { recipientUserId: recipientId.toString(), isRead: false }
            );
            expect(notificationRepo.countNotifications).toHaveBeenNthCalledWith(
                2,
                { recipientUserId: recipientId.toString(), isRead: false }
            );
            expect(result).toEqual({
                notifications: [
                    {
                        _id: notificationId,
                        type: "order_status_changed",
                        title: "Order status updated",
                        message: "Your order is now ready.",
                        refType: "order",
                        refId,
                        isRead: false,
                        readAt: null,
                        createdAt: now,
                    },
                ],
                pagination: { page: 2, limit: 10, total: 1 },
                unreadCount: 3,
            });
        });

        it("should scope the inbox to the recipient even without filters", async () => {
            notificationRepo.listNotifications.mockResolvedValue([]);
            notificationRepo.countNotifications
                .mockResolvedValueOnce(0)
                .mockResolvedValueOnce(2);

            const result = await service.listNotifications(otherUserId.toString(), {});

            expect(notificationRepo.listNotifications).toHaveBeenCalledWith(
                { recipientUserId: otherUserId.toString() },
                { skip: 0, limit: 20 }
            );
            expect(result.pagination).toEqual({ page: 1, limit: 20, total: 0 });
            expect(result.unreadCount).toBe(2);
        });

        it("should reject invalid filters before querying", async () => {
            for (const query of [
                { page: "0" },
                { limit: "51" },
                { recipientUserId: otherUserId.toString() },
                { unreadOnly: "maybe" },
            ]) {
                await expect(
                    service.listNotifications(recipientId.toString(), query)
                ).rejects.toMatchObject({
                    status: 400,
                    message: "Invalid notification filters",
                });
            }
            expect(notificationRepo.listNotifications).not.toHaveBeenCalled();
            expect(notificationRepo.countNotifications).not.toHaveBeenCalled();
        });
    });

    describe("markNotificationRead", () => {
        it("should mark the owner's unread notification as read", async () => {
            notificationRepo.markNotificationRead.mockResolvedValue(
                makeNotification({ isRead: true, readAt: now })
            );

            const result = await service.markNotificationRead(
                notificationId.toString(),
                recipientId.toString()
            );

            expect(notificationRepo.markNotificationRead).toHaveBeenCalledWith({
                _id: notificationId.toString(),
                recipientUserId: recipientId.toString(),
                isRead: false,
            });
            expect(result.isRead).toBe(true);
            expect(result.readAt).toBe(now);
        });

        it("should return an already read notification without rewriting it", async () => {
            notificationRepo.markNotificationRead.mockResolvedValue(null);
            notificationRepo.getNotification.mockResolvedValue(
                makeNotification({ isRead: true, readAt: now })
            );

            const result = await service.markNotificationRead(
                notificationId.toString(),
                recipientId.toString()
            );

            expect(notificationRepo.getNotification).toHaveBeenCalledWith({
                _id: notificationId.toString(),
                recipientUserId: recipientId.toString(),
            });
            expect(result.isRead).toBe(true);
        });

        it("should reject notifications owned by another user or missing", async () => {
            notificationRepo.markNotificationRead.mockResolvedValue(null);
            notificationRepo.getNotification.mockResolvedValue(null);

            await expect(
                service.markNotificationRead(
                    notificationId.toString(),
                    otherUserId.toString()
                )
            ).rejects.toMatchObject({
                status: 404,
                message: "Notification not found",
            });
            expect(notificationRepo.getNotification).toHaveBeenCalledWith({
                _id: notificationId.toString(),
                recipientUserId: otherUserId.toString(),
            });
        });

        it("should reject malformed notification ids before querying", async () => {
            await expect(
                service.markNotificationRead("bad-id", recipientId.toString())
            ).rejects.toMatchObject({
                status: 400,
                message: "Invalid notification id",
            });
            expect(notificationRepo.markNotificationRead).not.toHaveBeenCalled();
            expect(notificationRepo.getNotification).not.toHaveBeenCalled();
        });
    });

    describe("markAllNotificationsRead", () => {
        it("should mark only the user's unread notifications as read", async () => {
            notificationRepo.markAllNotificationsRead.mockResolvedValue({
                modifiedCount: 4,
            });

            const result = await service.markAllNotificationsRead(
                recipientId.toString()
            );

            expect(notificationRepo.markAllNotificationsRead).toHaveBeenCalledWith({
                recipientUserId: recipientId.toString(),
                isRead: false,
            });
            expect(result).toEqual({ modifiedCount: 4, unreadCount: 0 });
        });
    });
});
