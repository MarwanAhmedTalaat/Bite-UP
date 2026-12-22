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
jest.mock("../../../../src/modules/order/order.service");

const request = require("supertest");
const app = require("../../../../src/app");
const orderService = require("../../../../src/modules/order/order.service");
const restaurantRepo = require("../../../../src/modules/restaurant/restaurant.repository");
const staffRepo = require("../../../../src/modules/restaurant-staff/restaurantStaff.repository");
const userRepo = require("../../../../src/modules/user/user.repository");
const sessionService = require("../../../../src/modules/session/session.service.js");
const token = require("../../../../src/core/utils/token");
const AppError = require("../../../../src/core/utils/AppError");

describe("Order Routes", () => {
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
        adminStatus: "active",
        isOpen: true,
        isPublic: true,
    };
    const otherRestaurant = {
        _id: otherRestaurantId,
        ownerId: otherOwner._id,
        adminStatus: "active",
        isOpen: true,
        isPublic: true,
    };

    const ordersUrl = `/api/restaurants/${restaurantId}/orders`;
    const mineUrl = `${ordersUrl}/mine`;
    const myOrderUrl = `${mineUrl}/${orderId}`;
    const staffOrderUrl = `${ordersUrl}/${orderId}`;
    const statusUrl = `${staffOrderUrl}/status`;
    const customerMineUrl = "/api/orders/mine";
    const customerCancelUrl = `${customerMineUrl}/${orderId}/cancel`;

    const order = {
        _id: orderId,
        restaurantId,
        customerId: customer._id,
        status: "pending",
        isGroup: false,
        items: [],
        participants: [],
        totals: {
            itemCount: 0,
            quantity: 0,
            subtotalCents: 0,
            discountCents: 0,
            totalCents: 0,
        },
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
        restaurantRepo.getRestaurantById.mockImplementation(async id =>
            [restaurant, otherRestaurant].find(item => item._id.toString() === id) || null
        );
        staffRepo.getActiveStaffMember.mockImplementation(async (id, userId) => {
            if (id.toString() !== restaurantId) return null;
            if (userId === manager._id) return { userId, role: "manager", isActive: true };
            if (userId === cashier._id) return { userId, role: "cashier", isActive: true };
            return null;
        });
        orderService.createOrder.mockResolvedValue(order);
        orderService.listMyOrders.mockResolvedValue({
            orders: [order],
            pagination: { page: 1, limit: 20, total: 1 },
        });
        orderService.getMyOrder.mockResolvedValue(order);
        orderService.cancelMyOrder.mockResolvedValue({ ...order, status: "cancelled" });
        orderService.listRestaurantOrders.mockResolvedValue({
            orders: [order],
            pagination: { page: 1, limit: 20, total: 1 },
        });
        orderService.getRestaurantOrder.mockResolvedValue(order);
        orderService.updateOrderStatus.mockResolvedValue({
            ...order,
            status: "accepted",
        });
    });

    describe("Authentication", () => {
        it("should return 401 for every order route without a token", async () => {
            for (const [method, url, body] of [
                ["post", ordersUrl, {}],
                ["get", mineUrl, undefined],
                ["get", myOrderUrl, undefined],
                ["patch", `${myOrderUrl}/cancel`, undefined],
                ["get", ordersUrl, undefined],
                ["get", staffOrderUrl, undefined],
                ["patch", statusUrl, { status: "accepted" }],
                ["get", customerMineUrl, undefined],
                ["patch", customerCancelUrl, undefined],
            ]) {
                const prepared = request(app)[method](url);
                const response =
                    body === undefined ? await prepared : await prepared.send(body);
                expect(response.status).toBe(401);
            }
        });
    });

    describe("Customer routes", () => {
        it("should create an order from the caller's locked cart", async () => {
            const response = await call(customer, "post", ordersUrl, {});

            expect(response.status).toBe(201);
            expect(response.body).toEqual({ success: true, data: { order } });
            expect(orderService.createOrder).toHaveBeenCalledWith(restaurantId, customer);
        });

        it("should list and view the caller's own orders", async () => {
            const list = await call(customer, "get", mineUrl);
            expect(list.status).toBe(200);
            expect(list.body).toEqual({
                success: true,
                results: 1,
                data: {
                    orders: [order],
                    pagination: { page: 1, limit: 20, total: 1 },
                },
            });
            expect(orderService.listMyOrders).toHaveBeenCalledWith(
                restaurantId,
                customer,
                {}
            );

            const single = await call(customer, "get", myOrderUrl);
            expect(single.status).toBe(200);
            expect(single.body).toEqual({ success: true, data: { order } });
            expect(orderService.getMyOrder).toHaveBeenCalledWith(
                restaurantId,
                customer,
                orderId
            );
        });

        it("should cancel an eligible order", async () => {
            const response = await call(customer, "patch", `${myOrderUrl}/cancel`);

            expect(response.status).toBe(200);
            expect(response.body).toEqual({
                success: true,
                data: { order: { ...order, status: "cancelled" } },
            });
            expect(orderService.cancelMyOrder).toHaveBeenCalledWith(
                restaurantId,
                customer,
                orderId
            );
        });

        it("should map service errors to their status codes", async () => {
            orderService.createOrder.mockRejectedValueOnce(
                new AppError(409, "Cart is already checked out")
            );
            const conflict = await call(customer, "post", ordersUrl, {});
            expect(conflict.status).toBe(409);

            orderService.getMyOrder.mockRejectedValueOnce(
                new AppError(404, "Order not found")
            );
            const missing = await call(customer, "get", myOrderUrl);
            expect(missing.status).toBe(404);

            orderService.cancelMyOrder.mockRejectedValueOnce(
                new AppError(409, "Order cannot be cancelled")
            );
            const refused = await call(customer, "patch", `${myOrderUrl}/cancel`);
            expect(refused.status).toBe(409);
        });

        it("should list the caller's orders across all restaurants", async () => {
            const response = await call(
                customer,
                "get",
                `${customerMineUrl}?status=pending&page=2&limit=5`
            );

            expect(response.status).toBe(200);
            expect(response.body).toEqual({
                success: true,
                results: 1,
                data: {
                    orders: [order],
                    pagination: { page: 1, limit: 20, total: 1 },
                },
            });
            expect(orderService.listMyOrders).toHaveBeenCalledWith(
                undefined,
                customer,
                { status: "pending", page: "2", limit: "5" }
            );
        });

        it("should cancel the caller's pending order across all restaurants", async () => {
            const response = await call(customer, "patch", customerCancelUrl);

            expect(response.status).toBe(200);
            expect(response.body).toEqual({
                success: true,
                data: { order: { ...order, status: "cancelled" } },
            });
            expect(orderService.cancelMyOrder).toHaveBeenCalledWith(
                undefined,
                customer,
                orderId
            );
        });

        it("should map cross-restaurant cancellation conflicts and missing orders", async () => {
            orderService.cancelMyOrder.mockRejectedValueOnce(
                new AppError(409, "Order cannot be cancelled")
            );
            const conflict = await call(customer, "patch", customerCancelUrl);
            expect(conflict.status).toBe(409);

            orderService.cancelMyOrder.mockRejectedValueOnce(
                new AppError(404, "Order not found")
            );
            const missing = await call(customer, "patch", customerCancelUrl);
            expect(missing.status).toBe(404);
        });

        it("should reject customer access to restaurant management routes", async () => {
            for (const [method, url, body] of [
                ["get", ordersUrl, undefined],
                ["get", staffOrderUrl, undefined],
                ["patch", statusUrl, { status: "accepted" }],
            ]) {
                const response = await call(customer, method, url, body);
                expect(response.status).toBe(403);
            }
            expect(orderService.listRestaurantOrders).not.toHaveBeenCalled();
            expect(orderService.updateOrderStatus).not.toHaveBeenCalled();
        });
    });

    describe("Restaurant management routes", () => {
        it("should let the owner list and inspect orders", async () => {
            const list = await call(owner, "get", ordersUrl);
            expect(list.status).toBe(200);
            expect(orderService.listRestaurantOrders).toHaveBeenCalledWith(restaurant, {});

            const single = await call(owner, "get", staffOrderUrl);
            expect(single.status).toBe(200);
            expect(orderService.getRestaurantOrder).toHaveBeenCalledWith(
                restaurant,
                orderId
            );
        });

        it("should let active managers and cashiers work the queue", async () => {
            for (const staff of [manager, cashier]) {
                const list = await call(staff, "get", ordersUrl);
                expect(list.status).toBe(200);

                const updated = await call(staff, "patch", statusUrl, {
                    status: "accepted",
                });
                expect(updated.status).toBe(200);
                expect(updated.body).toEqual({
                    success: true,
                    data: { order: { ...order, status: "accepted" } },
                });
            }

            expect(orderService.updateOrderStatus).toHaveBeenCalledWith(
                restaurant,
                orderId,
                "accepted"
            );
        });

        it("should isolate management routes to the matching restaurant", async () => {
            const foreignUrl = `/api/restaurants/${otherRestaurantId}/orders`;
            const response = await call(owner, "get", foreignUrl);
            expect(response.status).toBe(403);

            const staffResponse = await call(
                manager,
                "get",
                `/api/restaurants/${otherRestaurantId}/orders`
            );
            expect(staffResponse.status).toBe(403);
            expect(orderService.listRestaurantOrders).not.toHaveBeenCalled();
        });

        it("should validate status bodies before calling the service", async () => {
            for (const body of [
                {},
                { status: "pending" },
                { status: "shipped" },
                { status: "accepted", note: "ok" },
            ]) {
                const response = await call(owner, "patch", statusUrl, body);
                expect(response.status).toBe(400);
            }
            expect(orderService.updateOrderStatus).not.toHaveBeenCalled();
        });

        it("should pass through transition conflicts", async () => {
            orderService.updateOrderStatus.mockRejectedValueOnce(
                new AppError(409, "Invalid order status transition")
            );

            const response = await call(owner, "patch", statusUrl, {
                status: "completed",
            });

            expect(response.status).toBe(409);
            expect(response.body).toEqual({
                success: false,
                message: "Invalid order status transition",
            });
        });

        it("should reject unknown restaurants and malformed ids", async () => {
            const missing = await call(
                owner,
                "get",
                "/api/restaurants/64b000000000000000000099/orders"
            );
            expect(missing.status).toBe(404);

            const malformed = await call(
                owner,
                "get",
                "/api/restaurants/not-an-id/orders"
            );
            expect(malformed.status).toBe(400);
        });
    });
});
