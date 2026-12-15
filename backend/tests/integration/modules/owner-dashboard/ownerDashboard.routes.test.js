jest.mock("../../../../src/modules/user/user.repository", () => ({
    getUser: jest.fn(),
}));
jest.mock("../../../../src/modules/session/session.service.js", () => ({
    isAccessSessionActive: jest.fn(),
}));
jest.mock("../../../../src/core/utils/token", () => ({
    verifyAccessToken: jest.fn(),
}));
jest.mock("../../../../src/modules/restaurant/restaurant.repository", () => ({
    getRestaurantById: jest.fn(),
}));
jest.mock("../../../../src/modules/restaurant-staff/restaurantStaff.repository", () => ({
    getActiveStaffMember: jest.fn(),
}));
jest.mock("../../../../src/modules/owner-dashboard/ownerDashboard.service");

const request = require("supertest");
const app = require("../../../../src/app");
const dashboardService = require("../../../../src/modules/owner-dashboard/ownerDashboard.service");
const restaurantRepo = require("../../../../src/modules/restaurant/restaurant.repository");
const staffRepo = require("../../../../src/modules/restaurant-staff/restaurantStaff.repository");
const userRepo = require("../../../../src/modules/user/user.repository");
const sessionService = require("../../../../src/modules/session/session.service.js");
const token = require("../../../../src/core/utils/token");
const AppError = require("../../../../src/core/utils/AppError");

describe("Owner Dashboard Routes", () => {
    const restaurantId = "64b000000000000000000010";
    const otherRestaurantId = "64b000000000000000000011";
    const orderId = "64b000000000000000000012";

    const account = (id, role) => ({
        _id: id,
        role,
        accountStatus: "active",
        isDeleted: false,
    });

    const owner = account("owner-1", "owner");
    const otherOwner = account("owner-2", "owner");
    const manager = account("manager-1", "customer");
    const cashier = account("cashier-1", "customer");
    const customer = account("customer-1", "customer");

    const restaurant = {
        _id: restaurantId,
        ownerId: owner._id,
        name: "Nubaria Grill",
        adminStatus: "active",
        isOpen: true,
        isPublic: true,
    };
    const otherRestaurant = {
        _id: otherRestaurantId,
        ownerId: otherOwner._id,
        name: "Other Grill",
        adminStatus: "active",
        isOpen: true,
        isPublic: true,
    };

    const dashboardUrl = `/api/restaurants/${restaurantId}/dashboard`;
    const overviewUrl = `${dashboardUrl}/overview`;
    const ordersUrl = `${dashboardUrl}/orders`;
    const insightsUrl = `${dashboardUrl}/insights`;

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
    const overview = { restaurant: { _id: restaurantId }, orders: counts };
    const insights = { catalog: {}, topItems: [], filters: { limit: 5 } };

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
        restaurantRepo.getRestaurantById.mockImplementation(async id =>
            [restaurant, otherRestaurant].find(
                item => item._id.toString() === id.toString()
            ) || null
        );
        staffRepo.getActiveStaffMember.mockImplementation(async (id, userId) => {
            if (id.toString() !== restaurantId) return null;
            if (userId === manager._id) {
                return { userId, role: "manager", isActive: true };
            }
            if (userId === cashier._id) {
                return { userId, role: "cashier", isActive: true };
            }
            return null;
        });
        dashboardService.getOverview.mockResolvedValue(overview);
        dashboardService.listOrders.mockResolvedValue({
            orders: [order],
            pagination,
            counts,
        });
        dashboardService.getInsights.mockResolvedValue(insights);
    });

    describe("Authentication", () => {
        it("should return 401 for every dashboard route without a token", async () => {
            for (const url of [overviewUrl, ordersUrl, insightsUrl]) {
                const response = await request(app).get(url);
                expect(response.status).toBe(401);
            }
            expect(dashboardService.getOverview).not.toHaveBeenCalled();
            expect(dashboardService.listOrders).not.toHaveBeenCalled();
            expect(dashboardService.getInsights).not.toHaveBeenCalled();
        });
    });

    describe("Restaurant management routes", () => {
        it("should let the owner read the overview", async () => {
            const response = await call(owner, "get", overviewUrl);

            expect(response.status).toBe(200);
            expect(response.body).toEqual({
                success: true,
                data: { overview },
            });
            expect(dashboardService.getOverview).toHaveBeenCalledWith(
                restaurant,
                {}
            );
        });

        it("should let an active manager read the order feed with filters", async () => {
            const response = await call(
                manager,
                "get",
                `${ordersUrl}?issue=true&limit=10`
            );

            expect(response.status).toBe(200);
            expect(response.body).toEqual({
                success: true,
                results: 1,
                data: { orders: [order], pagination, counts },
            });
            expect(dashboardService.listOrders).toHaveBeenCalledWith(restaurant, {
                issue: "true",
                limit: "10",
            });
        });

        it("should let the owner read insights", async () => {
            const response = await call(owner, "get", `${insightsUrl}?limit=3`);

            expect(response.status).toBe(200);
            expect(response.body).toEqual({
                success: true,
                data: { insights },
            });
            expect(dashboardService.getInsights).toHaveBeenCalledWith(restaurant, {
                limit: "3",
            });
        });

        it("should reject customers, non-managers and inactive managers", async () => {
            for (const user of [customer, cashier]) {
                for (const url of [overviewUrl, ordersUrl, insightsUrl]) {
                    const response = await call(user, "get", url);
                    expect(response.status).toBe(403);
                }
            }

            staffRepo.getActiveStaffMember.mockResolvedValueOnce({
                userId: manager._id,
                role: "manager",
                isActive: false,
            });
            const inactive = await call(manager, "get", overviewUrl);
            expect(inactive.status).toBe(403);

            expect(dashboardService.getOverview).not.toHaveBeenCalled();
            expect(dashboardService.listOrders).not.toHaveBeenCalled();
            expect(dashboardService.getInsights).not.toHaveBeenCalled();
        });

        it("should isolate dashboards to the matching restaurant", async () => {
            const foreignOverview = await call(
                owner,
                "get",
                `/api/restaurants/${otherRestaurantId}/dashboard/overview`
            );
            expect(foreignOverview.status).toBe(403);

            const foreignOrders = await call(
                manager,
                "get",
                `/api/restaurants/${otherRestaurantId}/dashboard/orders`
            );
            expect(foreignOrders.status).toBe(403);

            const foreignOwner = await call(
                otherOwner,
                "get",
                `/api/restaurants/${restaurantId}/dashboard/insights`
            );
            expect(foreignOwner.status).toBe(403);

            expect(dashboardService.getOverview).not.toHaveBeenCalled();
            expect(dashboardService.listOrders).not.toHaveBeenCalled();
            expect(dashboardService.getInsights).not.toHaveBeenCalled();
        });

        it("should reject malformed and unknown restaurant ids", async () => {
            const malformed = await call(
                owner,
                "get",
                "/api/restaurants/not-an-id/dashboard/overview"
            );
            expect(malformed.status).toBe(400);

            const missing = await call(
                owner,
                "get",
                "/api/restaurants/64b000000000000000000099/dashboard/overview"
            );
            expect(missing.status).toBe(404);
        });

        it("should pass through service validation errors", async () => {
            dashboardService.listOrders.mockRejectedValueOnce(
                new AppError(400, "Invalid dashboard order filters")
            );

            const response = await call(owner, "get", `${ordersUrl}?issue=bad`);

            expect(response.status).toBe(400);
            expect(response.body).toEqual({
                success: false,
                message: "Invalid dashboard order filters",
            });
        });
    });
});
