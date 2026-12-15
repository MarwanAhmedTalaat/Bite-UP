jest.mock("../../../../src/modules/user/user.repository", () => ({
    getUser: jest.fn(),
}));
jest.mock("../../../../src/modules/session/session.service.js", () => ({
    isAccessSessionActive: jest.fn(),
}));
jest.mock("../../../../src/core/utils/token", () => ({
    verifyAccessToken: jest.fn(),
}));
jest.mock("../../../../src/modules/admin-dashboard/adminDashboard.service");

const request = require("supertest");
const app = require("../../../../src/app");
const dashboardService = require("../../../../src/modules/admin-dashboard/adminDashboard.service");
const userRepo = require("../../../../src/modules/user/user.repository");
const sessionService = require("../../../../src/modules/session/session.service.js");
const token = require("../../../../src/core/utils/token");
const AppError = require("../../../../src/core/utils/AppError");

describe("Admin Dashboard Routes", () => {
    const restaurantId = "64b000000000000000000010";
    const orderId = "64b000000000000000000012";

    const account = (id, role) => ({
        _id: id,
        role,
        accountStatus: "active",
        isDeleted: false,
    });

    const admin = account("admin-1", "admin");
    const owner = account("owner-1", "owner");
    const customer = account("customer-1", "customer");
    const manager = account("manager-1", "customer");
    const cashier = account("cashier-1", "customer");

    const overviewUrl = "/api/admin/dashboard/overview";
    const restaurantsUrl = "/api/admin/dashboard/restaurants";
    const statusUrl = `/api/admin/dashboard/restaurants/${restaurantId}/status`;
    const ordersUrl = "/api/admin/dashboard/orders";

    const restaurant = {
        _id: restaurantId,
        ownerId: owner._id,
        name: "Nubaria Grill",
        adminStatus: "active",
        isOpen: false,
        isPublic: true,
        approvalStatus: "approved",
    };
    const order = {
        _id: orderId,
        restaurantId,
        customerId: customer._id,
        status: "cancelled",
        isIssue: true,
        issueType: "cancelled",
        qrCode: `biteup://order/${orderId}?v=1&restaurantId=${restaurantId}`,
    };
    const pagination = { page: 1, limit: 20, total: 1 };
    const counts = {
        total: 1,
        byStatus: {
            pending: 0,
            accepted: 0,
            preparing: 0,
            ready: 0,
            completed: 0,
            cancelled: 1,
            rejected: 0,
        },
        completed: 0,
        active: 0,
        issue: 1,
    };
    const overview = {
        users: { total: 10 },
        restaurants: { total: 4 },
        orders: counts,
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
        dashboardService.getOverview.mockResolvedValue(overview);
        dashboardService.listRestaurants.mockResolvedValue({
            restaurants: [restaurant],
            pagination,
        });
        dashboardService.updateRestaurantStatus.mockResolvedValue(restaurant);
        dashboardService.listOrders.mockResolvedValue({
            orders: [order],
            pagination,
            counts,
        });
    });

    describe("Authentication", () => {
        it("should return 401 for every admin dashboard route without a token", async () => {
            for (const [method, url, body] of [
                ["get", overviewUrl, undefined],
                ["get", restaurantsUrl, undefined],
                ["patch", statusUrl, { action: "suspend" }],
                ["get", ordersUrl, undefined],
            ]) {
                const prepared = request(app)[method](url);
                const response =
                    body === undefined ? await prepared : await prepared.send(body);
                expect(response.status).toBe(401);
            }
            expect(dashboardService.getOverview).not.toHaveBeenCalled();
            expect(dashboardService.listRestaurants).not.toHaveBeenCalled();
            expect(dashboardService.updateRestaurantStatus).not.toHaveBeenCalled();
            expect(dashboardService.listOrders).not.toHaveBeenCalled();
        });
    });

    describe("Admin RBAC", () => {
        it("should reject every non-admin role on every route", async () => {
            for (const user of [customer, owner, manager, cashier]) {
                for (const [method, url, body] of [
                    ["get", overviewUrl, undefined],
                    ["get", restaurantsUrl, undefined],
                    ["patch", statusUrl, { action: "suspend" }],
                    ["get", ordersUrl, undefined],
                ]) {
                    const response = await call(user, method, url, body);
                    expect(response.status).toBe(403);
                }
            }
            expect(dashboardService.getOverview).not.toHaveBeenCalled();
            expect(dashboardService.listRestaurants).not.toHaveBeenCalled();
            expect(dashboardService.updateRestaurantStatus).not.toHaveBeenCalled();
            expect(dashboardService.listOrders).not.toHaveBeenCalled();
        });
    });

    describe("Admin routes", () => {
        it("should return the platform overview", async () => {
            const response = await call(admin, "get", overviewUrl);

            expect(response.status).toBe(200);
            expect(response.body).toEqual({
                success: true,
                data: { overview },
            });
            expect(dashboardService.getOverview).toHaveBeenCalledWith({});
        });

        it("should pass an invalid overview query to the service and map its error", async () => {
            dashboardService.getOverview.mockRejectedValueOnce(
                new AppError(400, "Invalid dashboard filters")
            );

            const response = await call(admin, "get", `${overviewUrl}?limit=10`);

            expect(response.status).toBe(400);
            expect(response.body).toEqual({
                success: false,
                message: "Invalid dashboard filters",
            });
        });

        it("should list restaurants with filters", async () => {
            const response = await call(
                admin,
                "get",
                `${restaurantsUrl}?status=suspended&page=2&limit=5`
            );

            expect(response.status).toBe(200);
            expect(response.body).toEqual({
                success: true,
                results: 1,
                data: { restaurants: [restaurant], pagination },
            });
            expect(dashboardService.listRestaurants).toHaveBeenCalledWith({
                status: "suspended",
                page: "2",
                limit: "5",
            });
        });

        it("should map invalid restaurant filter errors to 400", async () => {
            dashboardService.listRestaurants.mockRejectedValueOnce(
                new AppError(400, "Invalid restaurant filters")
            );

            const response = await call(admin, "get", `${restaurantsUrl}?status=bad`);

            expect(response.status).toBe(400);
            expect(response.body).toEqual({
                success: false,
                message: "Invalid restaurant filters",
            });
        });

        it("should update restaurant status and pass the admin id", async () => {
            const response = await call(admin, "patch", statusUrl, {
                action: "suspend",
                reason: "Hygiene violation",
            });

            expect(response.status).toBe(200);
            expect(response.body).toEqual({
                success: true,
                data: { restaurant },
            });
            expect(dashboardService.updateRestaurantStatus).toHaveBeenCalledWith(
                restaurantId,
                admin._id,
                { action: "suspend", reason: "Hygiene violation" }
            );
        });

        it("should validate restaurant status payloads before calling the service", async () => {
            for (const body of [
                {},
                { action: "delete" },
                { action: "approve", isPublic: true },
                { action: "approve", reason: "Hygiene violation" },
                { action: "suspend", reason: "no" },
            ]) {
                const response = await call(admin, "patch", statusUrl, body);
                expect(response.status).toBe(400);
            }
            expect(dashboardService.updateRestaurantStatus).not.toHaveBeenCalled();
        });

        it("should pass through malformed ids, missing restaurants and conflicts", async () => {
            dashboardService.updateRestaurantStatus.mockRejectedValueOnce(
                new AppError(400, "Invalid restaurant id")
            );
            const malformed = await call(
                admin,
                "patch",
                "/api/admin/dashboard/restaurants/not-an-id/status",
                { action: "approve" }
            );
            expect(malformed.status).toBe(400);

            dashboardService.updateRestaurantStatus.mockRejectedValueOnce(
                new AppError(404, "Restaurant not found")
            );
            const missing = await call(admin, "patch", statusUrl, {
                action: "approve",
            });
            expect(missing.status).toBe(404);

            dashboardService.updateRestaurantStatus.mockRejectedValueOnce(
                new AppError(409, "Restaurant is already suspended")
            );
            const conflict = await call(admin, "patch", statusUrl, {
                action: "suspend",
            });
            expect(conflict.status).toBe(409);
            expect(conflict.body).toEqual({
                success: false,
                message: "Restaurant is already suspended",
            });
        });

        it("should list platform orders with filters and counts", async () => {
            const response = await call(
                admin,
                "get",
                `${ordersUrl}?issue=true&limit=10`
            );

            expect(response.status).toBe(200);
            expect(response.body).toEqual({
                success: true,
                results: 1,
                data: { orders: [order], pagination, counts },
            });
            expect(dashboardService.listOrders).toHaveBeenCalledWith({
                issue: "true",
                limit: "10",
            });
        });

        it("should pass through order filter errors", async () => {
            dashboardService.listOrders.mockRejectedValueOnce(
                new AppError(400, "Invalid order filters")
            );

            const response = await call(admin, "get", `${ordersUrl}?issue=bad`);

            expect(response.status).toBe(400);
            expect(response.body).toEqual({
                success: false,
                message: "Invalid order filters",
            });
        });
    });
});
