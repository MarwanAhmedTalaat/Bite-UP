const mongoose = require("mongoose");

const service = require("../../../../src/modules/owner-dashboard/ownerDashboard.service");
const orderRepo = require("../../../../src/modules/order/order.repository");
const categoryRepo = require("../../../../src/modules/menu/menuCategory.repository");
const itemRepo = require("../../../../src/modules/menu/menuItem.repository");
const offerRepo = require("../../../../src/modules/offer/offer.repository");
const reviewRepo = require("../../../../src/modules/review/review.repository");
const { buildOrderQrCode } = require("../../../../src/modules/order/order.qr");

jest.mock("../../../../src/modules/order/order.repository", () => ({
    getOrderStatusSummary: jest.fn(),
    listOrders: jest.fn(),
    countOrders: jest.fn(),
    getTopOrderedItems: jest.fn(),
}));
jest.mock("../../../../src/modules/menu/menuCategory.repository", () => ({
    countCategories: jest.fn(),
}));
jest.mock("../../../../src/modules/menu/menuItem.repository", () => ({
    countItems: jest.fn(),
}));
jest.mock("../../../../src/modules/offer/offer.repository", () => ({
    countOffers: jest.fn(),
}));
jest.mock("../../../../src/modules/review/review.repository", () => ({
    getRatingSummary: jest.fn(),
}));

describe("Owner Dashboard Service", () => {
    const restaurantId = new mongoose.Types.ObjectId();
    const customerId = new mongoose.Types.ObjectId();
    const cartId = new mongoose.Types.ObjectId();
    const orderId = new mongoose.Types.ObjectId();
    const otherOrderId = new mongoose.Types.ObjectId();
    const itemId = new mongoose.Types.ObjectId();
    const now = new Date("2026-06-01T12:00:00.000Z");

    const restaurant = {
        _id: restaurantId,
        name: "Nubaria Grill",
        adminStatus: "active",
        isOpen: true,
        isPublic: true,
        suspensionReason: null,
    };

    const makeOrder = (overrides = {}) => ({
        _id: orderId,
        restaurantId,
        customerId,
        cartId,
        status: "pending",
        isGroup: false,
        items: [
            {
                itemId,
                participantId: customerId,
                name: "Beef Burger",
                quantity: 2,
                unitOriginalPriceCents: 1999,
                unitDiscountCents: 300,
                unitFinalPriceCents: 1699,
                offerId: null,
                offerTitle: null,
            },
        ],
        participants: [
            {
                userId: customerId,
                itemCount: 1,
                quantity: 2,
                subtotalCents: 3998,
                discountCents: 600,
                totalCents: 3398,
            },
        ],
        totals: {
            itemCount: 1,
            quantity: 2,
            subtotalCents: 3998,
            discountCents: 600,
            totalCents: 3398,
        },
        statusUpdatedAt: now,
        createdAt: now,
        updatedAt: now,
        ...overrides,
    });

    const statusRows = [
        { _id: "completed", count: 2, totalCents: 5000 },
        { _id: "pending", count: 1, totalCents: 1500 },
        { _id: "cancelled", count: 1, totalCents: 700 },
        { _id: "rejected", count: 1, totalCents: 300 },
    ];

    beforeEach(() => {
        jest.clearAllMocks();
        categoryRepo.countCategories.mockImplementation(async filter =>
            filter.isActive ? 1 : 2
        );
        itemRepo.countItems.mockImplementation(async filter => {
            if (filter.isAvailable) return 2;
            if (filter.type === "combo") return 1;
            return 3;
        });
        offerRepo.countOffers.mockImplementation(async filter =>
            filter.isActive ? 1 : 2
        );
        reviewRepo.getRatingSummary.mockResolvedValue({
            averageRating: 4.666,
            reviewCount: 3,
        });
        orderRepo.getOrderStatusSummary.mockResolvedValue(statusRows);
        orderRepo.listOrders.mockResolvedValue([
            makeOrder({
                _id: orderId,
                status: "completed",
            }),
            makeOrder({
                _id: otherOrderId,
                status: "pending",
            }),
            makeOrder({
                _id: new mongoose.Types.ObjectId(),
                status: "cancelled",
            }),
            makeOrder({
                _id: new mongoose.Types.ObjectId(),
                status: "rejected",
            }),
        ]);
        orderRepo.countOrders.mockResolvedValue(4);
        orderRepo.getTopOrderedItems.mockResolvedValue([
            {
                itemId,
                name: "Beef Burger",
                quantity: 5,
                orderCount: 2,
                totalCents: 8495,
            },
        ]);
    });

    describe("getOverview", () => {
        it("should return restaurant, catalog, order, revenue and review summaries", async () => {
            const overview = await service.getOverview(restaurant, {});

            expect(overview).toEqual({
                restaurant: {
                    _id: restaurantId,
                    name: "Nubaria Grill",
                    adminStatus: "active",
                    isOpen: true,
                    isPublic: true,
                    operatingMode: "open",
                    suspensionReason: null,
                },
                catalog: {
                    categories: { total: 2, active: 1, inactive: 1 },
                    items: {
                        total: 3,
                        available: 2,
                        unavailable: 1,
                        regular: 2,
                        combo: 1,
                    },
                    offers: { total: 2, active: 1, inactive: 1 },
                },
                orders: {
                    total: 5,
                    byStatus: {
                        pending: 1,
                        accepted: 0,
                        preparing: 0,
                        ready: 0,
                        completed: 2,
                        cancelled: 1,
                        rejected: 1,
                    },
                    completed: 2,
                    active: 1,
                    issue: 2,
                },
                revenue: {
                    completedTotalCents: 5000,
                    activeTotalCents: 1500,
                    issueTotalCents: 1000,
                    totalOrderedCents: 7500,
                    averageCompletedOrderCents: 2500,
                },
                reviews: { averageRating: 4.67, reviewCount: 3 },
            });

            expect(categoryRepo.countCategories).toHaveBeenCalledWith({
                restaurantId,
            });
            expect(categoryRepo.countCategories).toHaveBeenCalledWith({
                restaurantId,
                isActive: true,
            });
            expect(itemRepo.countItems).toHaveBeenCalledWith({ restaurantId });
            expect(itemRepo.countItems).toHaveBeenCalledWith({
                restaurantId,
                isAvailable: true,
            });
            expect(itemRepo.countItems).toHaveBeenCalledWith({
                restaurantId,
                type: "combo",
            });
            expect(offerRepo.countOffers).toHaveBeenCalledWith({ restaurantId });
            expect(offerRepo.countOffers).toHaveBeenCalledWith({
                restaurantId,
                isActive: true,
            });
            expect(orderRepo.getOrderStatusSummary).toHaveBeenCalledWith(
                restaurantId
            );
            expect(reviewRepo.getRatingSummary).toHaveBeenCalledWith(restaurantId);
        });

        it("should map restaurant operating modes", async () => {
            const closed = await service.getOverview(
                { ...restaurant, isOpen: false },
                {}
            );
            expect(closed.restaurant.operatingMode).toBe("closed");

            const suspended = await service.getOverview(
                {
                    ...restaurant,
                    adminStatus: "suspended",
                    isOpen: true,
                    suspensionReason: "Hygiene",
                },
                {}
            );
            expect(suspended.restaurant.operatingMode).toBe("suspended");
            expect(suspended.restaurant.suspensionReason).toBe("Hygiene");
        });

        it("should default empty order and review summaries to zero", async () => {
            orderRepo.getOrderStatusSummary.mockResolvedValueOnce([]);
            reviewRepo.getRatingSummary.mockResolvedValueOnce(null);

            const overview = await service.getOverview(restaurant, {});

            expect(overview.orders.total).toBe(0);
            expect(overview.orders.byStatus.completed).toBe(0);
            expect(overview.orders.issue).toBe(0);
            expect(overview.revenue).toEqual({
                completedTotalCents: 0,
                activeTotalCents: 0,
                issueTotalCents: 0,
                totalOrderedCents: 0,
                averageCompletedOrderCents: 0,
            });
            expect(overview.reviews).toEqual({
                averageRating: 0,
                reviewCount: 0,
            });
        });

        it("should reject overview filters", async () => {
            await expect(
                service.getOverview(restaurant, { limit: "10" })
            ).rejects.toMatchObject({
                status: 400,
                message: "Invalid dashboard filters",
            });
            expect(orderRepo.getOrderStatusSummary).not.toHaveBeenCalled();
        });
    });

    describe("listOrders", () => {
        it("should return all order outcomes with qr codes and issue flags", async () => {
            const result = await service.listOrders(restaurant, {});

            expect(result.pagination).toEqual({ page: 1, limit: 20, total: 4 });
            expect(result.orders).toHaveLength(4);
            expect(result.orders.map(order => order.status)).toEqual([
                "completed",
                "pending",
                "cancelled",
                "rejected",
            ]);
            expect(result.orders.map(order => order.isIssue)).toEqual([
                false,
                false,
                true,
                true,
            ]);
            expect(result.orders.map(order => order.issueType)).toEqual([
                null,
                null,
                "cancelled",
                "rejected",
            ]);
            expect(result.orders[0].qrCode).toBe(
                buildOrderQrCode(
                    orderRepo.listOrders.mock.calls[0][0] &&
                        makeOrder({ status: "completed" })
                )
            );
            for (const order of result.orders) {
                expect(typeof order.qrCode).toBe("string");
                expect(order.qrCode).toContain(order._id.toString());
                expect(order.qrCode).not.toContain(customerId.toString());
            }
            expect(result.counts).toEqual({
                total: 5,
                byStatus: {
                    pending: 1,
                    accepted: 0,
                    preparing: 0,
                    ready: 0,
                    completed: 2,
                    cancelled: 1,
                    rejected: 1,
                },
                completed: 2,
                active: 1,
                issue: 2,
            });
        });

        it("should build strict status, issue, date and pagination filters", async () => {
            await service.listOrders(restaurant, {
                status: "cancelled",
                issue: "true",
                from: "2026-06-01T00:00:00.000Z",
                to: "2026-06-30T23:59:59.000Z",
                page: "2",
                limit: "10",
            });

            const filter = orderRepo.listOrders.mock.calls[0][0];
            expect(filter).toEqual({
                restaurantId,
                $and: [
                    { status: "cancelled" },
                    { status: { $in: ["cancelled", "rejected"] } },
                ],
                createdAt: {
                    $gte: new Date("2026-06-01T00:00:00.000Z"),
                    $lte: new Date("2026-06-30T23:59:59.000Z"),
                },
            });
            expect(orderRepo.listOrders).toHaveBeenCalledWith(filter, {
                skip: 10,
                limit: 10,
            });
            expect(orderRepo.countOrders).toHaveBeenCalledWith(filter);
        });

        it("should filter non-issue orders directly", async () => {
            await service.listOrders(restaurant, { issue: "false" });

            expect(orderRepo.listOrders).toHaveBeenCalledWith(
                {
                    restaurantId,
                    status: { $nin: ["cancelled", "rejected"] },
                },
                { skip: 0, limit: 20 }
            );
        });

        it("should reject invalid order filters before querying", async () => {
            for (const query of [
                { status: "shipped" },
                { issue: "maybe" },
                { from: "bad-date" },
                { extra: "value" },
                {
                    from: "2026-07-01T00:00:00.000Z",
                    to: "2026-06-01T00:00:00.000Z",
                },
            ]) {
                await expect(
                    service.listOrders(restaurant, query)
                ).rejects.toMatchObject({
                    status: 400,
                    message: "Invalid dashboard order filters",
                });
            }
            expect(orderRepo.listOrders).not.toHaveBeenCalled();
        });
    });

    describe("getInsights", () => {
        it("should return catalog counts and top ordered items", async () => {
            const insights = await service.getInsights(restaurant, {});

            expect(insights).toEqual({
                catalog: {
                    categories: { total: 2, active: 1, inactive: 1 },
                    items: {
                        total: 3,
                        available: 2,
                        unavailable: 1,
                        regular: 2,
                        combo: 1,
                    },
                    offers: { total: 2, active: 1, inactive: 1 },
                },
                topItems: [
                    {
                        itemId,
                        name: "Beef Burger",
                        quantity: 5,
                        orderCount: 2,
                        totalCents: 8495,
                    },
                ],
                filters: { from: null, to: null, limit: 5 },
            });
            expect(orderRepo.getTopOrderedItems).toHaveBeenCalledWith(
                restaurantId,
                { limit: 5 }
            );
        });

        it("should pass parsed date and limit filters to the aggregation", async () => {
            const insights = await service.getInsights(restaurant, {
                from: "2026-06-01T00:00:00.000Z",
                to: "2026-06-30T23:59:59.000Z",
                limit: "3",
            });

            expect(orderRepo.getTopOrderedItems).toHaveBeenCalledWith(
                restaurantId,
                {
                    from: new Date("2026-06-01T00:00:00.000Z"),
                    to: new Date("2026-06-30T23:59:59.000Z"),
                    limit: 3,
                }
            );
            expect(insights.filters).toEqual({
                from: new Date("2026-06-01T00:00:00.000Z"),
                to: new Date("2026-06-30T23:59:59.000Z"),
                limit: 3,
            });
        });

        it("should reject invalid insight filters before aggregating", async () => {
            for (const query of [
                { limit: "21" },
                { from: "bad-date" },
                { status: "completed" },
            ]) {
                await expect(
                    service.getInsights(restaurant, query)
                ).rejects.toMatchObject({
                    status: 400,
                    message: "Invalid dashboard insight filters",
                });
            }
            expect(orderRepo.getTopOrderedItems).not.toHaveBeenCalled();
        });
    });
});
