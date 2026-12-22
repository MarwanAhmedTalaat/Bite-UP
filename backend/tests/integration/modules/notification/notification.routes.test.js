jest.mock("../../../../src/modules/user/user.repository", () => ({
    getUser: jest.fn(),
}));
jest.mock("../../../../src/modules/session/session.service.js", () => ({
    isAccessSessionActive: jest.fn(),
}));
jest.mock("../../../../src/core/utils/token", () => ({
    verifyAccessToken: jest.fn(),
}));
jest.mock("../../../../src/modules/notification/notification.service", () => ({
    listNotifications: jest.fn(),
    markNotificationRead: jest.fn(),
    markAllNotificationsRead: jest.fn(),
}));

const request = require("supertest");
const app = require("../../../../src/app");
const notificationService = require(
    "../../../../src/modules/notification/notification.service"
);
const userRepo = require("../../../../src/modules/user/user.repository");
const sessionService = require(
    "../../../../src/modules/session/session.service.js"
);
const token = require("../../../../src/core/utils/token");
const AppError = require("../../../../src/core/utils/AppError");

describe("Notification Routes", () => {
    const notificationId = "64b000000000000000000010";
    const customer = {
        _id: "customer-1",
        role: "customer",
        accountStatus: "active",
        isDeleted: false,
    };
    const owner = {
        _id: "owner-1",
        role: "owner",
        accountStatus: "active",
        isDeleted: false,
    };
    const admin = {
        _id: "admin-1",
        role: "admin",
        accountStatus: "active",
        isDeleted: false,
    };

    const listUrl = "/api/notifications";
    const readUrl = `/api/notifications/${notificationId}/read`;
    const readAllUrl = "/api/notifications/read-all";

    const notification = {
        _id: notificationId,
        type: "order_status_changed",
        title: "Order status updated",
        message: "Your order is now ready.",
        refType: "order",
        refId: "64b000000000000000000011",
        isRead: false,
        readAt: null,
    };

    const authenticateAs = user => {
        token.verifyAccessToken.mockReturnValue({
            userId: user._id,
            sessionId: `${user._id}-session`,
        });
        userRepo.getUser.mockResolvedValue(user);
    };

    const call = (user, method, url, body) => {
        authenticateAs(user);
        const prepared = request(app)[method](url).set(
            "Authorization",
            "Bearer valid-token"
        );
        return body === undefined ? prepared : prepared.send(body);
    };

    beforeEach(() => {
        jest.clearAllMocks();
        sessionService.isAccessSessionActive.mockResolvedValue(true);
        notificationService.listNotifications.mockResolvedValue({
            notifications: [notification],
            pagination: { page: 1, limit: 20, total: 1 },
            unreadCount: 1,
        });
        notificationService.markNotificationRead.mockResolvedValue({
            ...notification,
            isRead: true,
        });
        notificationService.markAllNotificationsRead.mockResolvedValue({
            modifiedCount: 1,
            unreadCount: 0,
        });
    });

    describe("Authentication", () => {
        it("should return 401 for every notification route without a token", async () => {
            for (const [method, url] of [
                ["get", listUrl],
                ["patch", readUrl],
                ["patch", readAllUrl],
            ]) {
                const response = await request(app)[method](url);
                expect(response.status).toBe(401);
            }
            expect(notificationService.listNotifications).not.toHaveBeenCalled();
            expect(notificationService.markNotificationRead).not.toHaveBeenCalled();
            expect(
                notificationService.markAllNotificationsRead
            ).not.toHaveBeenCalled();
        });
    });

    describe("Authorization", () => {
        it("should allow any active authenticated role to access only its own inbox", async () => {
            for (const user of [customer, owner, admin]) {
                const response = await call(user, "get", listUrl);

                expect(response.status).toBe(200);
                expect(notificationService.listNotifications).toHaveBeenCalledWith(
                    user._id,
                    {}
                );
            }
        });

        it("should reject inactive and deleted accounts", async () => {
            authenticateAs({
                ...customer,
                accountStatus: "suspended",
            });
            const suspended = await request(app)
                .get(listUrl)
                .set("Authorization", "Bearer valid-token");
            expect(suspended.status).toBe(403);

            authenticateAs({ ...customer, isDeleted: true });
            const deleted = await request(app)
                .get(listUrl)
                .set("Authorization", "Bearer valid-token");
            expect(deleted.status).toBe(403);

            expect(notificationService.listNotifications).not.toHaveBeenCalled();
        });
    });

    describe("GET /api/notifications", () => {
        it("should return the user's notifications with pagination and unread count", async () => {
            const response = await call(
                customer,
                "get",
                `${listUrl}?page=1&limit=10&unreadOnly=true`
            );

            expect(response.status).toBe(200);
            expect(response.body).toEqual({
                success: true,
                results: 1,
                data: {
                    notifications: [notification],
                    pagination: { page: 1, limit: 20, total: 1 },
                    unreadCount: 1,
                },
            });
            expect(notificationService.listNotifications).toHaveBeenCalledWith(
                customer._id,
                { page: "1", limit: "10", unreadOnly: "true" }
            );
        });

        it("should map invalid query filters to 400", async () => {
            notificationService.listNotifications.mockRejectedValueOnce(
                new AppError(400, "Invalid notification filters")
            );

            const response = await call(customer, "get", `${listUrl}?limit=999`);

            expect(response.status).toBe(400);
            expect(response.body).toEqual({
                success: false,
                message: "Invalid notification filters",
            });
        });
    });

    describe("PATCH /api/notifications/:id/read", () => {
        it("should mark the authenticated user's notification as read", async () => {
            const response = await call(customer, "patch", readUrl);

            expect(response.status).toBe(200);
            expect(response.body).toEqual({
                success: true,
                data: {
                    notification: { ...notification, isRead: true },
                },
            });
            expect(notificationService.markNotificationRead).toHaveBeenCalledWith(
                notificationId,
                customer._id
            );
        });

        it("should ignore body ownership fields and pass the authenticated user", async () => {
            await call(customer, "patch", readUrl, {
                recipientUserId: "owner-1",
            });

            expect(notificationService.markNotificationRead).toHaveBeenCalledWith(
                notificationId,
                customer._id
            );
        });

        it("should map invalid ids to 400 and foreign or missing notifications to 404", async () => {
            notificationService.markNotificationRead.mockRejectedValueOnce(
                new AppError(400, "Invalid notification id")
            );
            const malformed = await call(
                customer,
                "patch",
                "/api/notifications/bad-id/read"
            );
            expect(malformed.status).toBe(400);

            notificationService.markNotificationRead.mockRejectedValueOnce(
                new AppError(404, "Notification not found")
            );
            const foreign = await call(owner, "patch", readUrl);
            expect(foreign.status).toBe(404);
            expect(foreign.body).toEqual({
                success: false,
                message: "Notification not found",
            });
        });
    });

    describe("PATCH /api/notifications/read-all", () => {
        it("should mark all unread notifications for the authenticated user", async () => {
            const response = await call(owner, "patch", readAllUrl);

            expect(response.status).toBe(200);
            expect(response.body).toEqual({
                success: true,
                data: { modifiedCount: 1, unreadCount: 0 },
            });
            expect(
                notificationService.markAllNotificationsRead
            ).toHaveBeenCalledWith(owner._id);
        });
    });
});
