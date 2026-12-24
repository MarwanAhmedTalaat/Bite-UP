const mongoose = require("mongoose");

const service = require("../../../../src/modules/admin-dashboard/adminDashboard.service");
const userRepo = require("../../../../src/modules/user/user.repository");
const restaurantRepo = require("../../../../src/modules/restaurant/restaurant.repository");
const orderRepo = require("../../../../src/modules/order/order.repository");
const reviewRepo = require("../../../../src/modules/review/review.repository");
const { emitNotification } = require("../../../../src/modules/notification/notification.service");
const { buildOrderQrCode } = require("../../../../src/modules/order/order.qr");

jest.mock("../../../../src/modules/user/user.repository", () => ({
    countUsers: jest.fn(),
}));
jest.mock("../../../../src/modules/restaurant/restaurant.repository", () => ({
    countRestaurants: jest.fn(),
    listRestaurantsForAdmin: jest.fn(),
    getRestaurantById: jest.fn(),
    updateRestaurant: jest.fn(),
}));
jest.mock("../../../../src/modules/order/order.repository", () => ({
    getPlatformOrderStatusSummary: jest.fn(),
    listOrders: jest.fn(),
    countOrders: jest.fn(),
}));
jest.mock("../../../../src/modules/review/review.repository", () => ({
    getPlatformRatingSummary: jest.fn(),
}));
jest.mock("../../../../src/modules/notification/notification.service", () => ({
    emitNotification: jest.fn(),
}));

describe("Admin Dashboard Service", () => {
    const restaurantId = new mongoose.Types.ObjectId();
    const otherRestaurantId = new mongoose.Types.ObjectId();
    const ownerId = new mongoose.Types.ObjectId();
    const adminId = new mongoose.Types.ObjectId();
    const customerId = new mongoose.Types.ObjectId();
    const cartId = new mongoose.Types.ObjectId();
    const orderId = new mongoose.Types.ObjectId();
    const now = new Date("2026-06-01T12:00:00.000Z");
    const address = {
        city: "New Nubaria City",
        district: "Central",
        street: "Market Road",
    };

    const makeRestaurant = (overrides = {}) => ({
        _id: restaurantId,
        applicationId: new mongoose.Types.ObjectId(),
        ownerId,
        name: "Nubaria Grill",
        description: "Local grilled food",
        contactPhone: "+201012345678",
        address,
        adminStatus: "active",
        isOpen: false,
        isPublic: false,
        suspendedAt: null,
        suspendedBy: null,
        suspensionReason: null,
        createdAt: now,
        updatedAt: now,
        ...overrides,
    });

    const makeOrder = (overrides = {}) => ({
        _id: orderId,
        restaurantId,
        customerId,
        cartId,
        status: "pending",
        isGroup: false,
        items: [],
        participants: [],
        totals: {
            itemCount: 0,
            quantity: 0,
            subtotalCents: 0,
            discountCents: 0,
            totalCents: 1500,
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
        userRepo.countUsers.mockImplementation(async filter => {
            if (filter.role) {
                return { customer: 7, owner: 2, admin: 1 }[filter.role];
            }
            if (filter.accountStatus) {
                return {
                    active: 8,
                    pending_activation: 1,
                    suspended: 1,
                    blocked: 0,
                }[filter.accountStatus];
            }
            return 10;
        });
        restaurantRepo.countRestaurants.mockImplementation(async filter => {
            if (filter.adminStatus === "active") return 3;
            if (filter.adminStatus === "suspended") return 1;
            if (filter.isPublic === true) return 2;
            if (filter.isPublic === false) return 2;
            return 4;
        });
        restaurantRepo.listRestaurantsForAdmin.mockResolvedValue([makeRestaurant()]);
        restaurantRepo.getRestaurantById.mockResolvedValue(makeRestaurant());
        restaurantRepo.updateRestaurant.mockResolvedValue(
            makeRestaurant({ isOpen: false })
        );
        orderRepo.getPlatformOrderStatusSummary.mockResolvedValue(statusRows);
        orderRepo.listOrders.mockResolvedValue([
            makeOrder({ status: "completed" }),
            makeOrder({ _id: new mongoose.Types.ObjectId(), status: "pending" }),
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
        reviewRepo.getPlatformRatingSummary.mockResolvedValue({
            averageRating: 4.666,
            reviewCount: 3,
        });
    });

    describe("getOverview", () => {
        it("should return user, restaurant, order, revenue and review summaries", async () => {
            const overview = await service.getOverview({});

            expect(overview).toEqual({
                users: {
                    total: 10,
                    byRole: { customer: 7, owner: 2, admin: 1 },
                    byStatus: {
                        active: 8,
                        pending_activation: 1,
                        suspended: 1,
                        blocked: 0,
                    },
                },
                restaurants: {
                    total: 4,
                    byStatus: { active: 3, suspended: 1 },
                    byApproval: { pending: 2, approved: 2 },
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

            expect(userRepo.countUsers).toHaveBeenCalledWith({});
            expect(userRepo.countUsers).toHaveBeenCalledWith({ role: "customer" });
            expect(userRepo.countUsers).toHaveBeenCalledWith({ role: "owner" });
            expect(userRepo.countUsers).toHaveBeenCalledWith({ role: "admin" });
            expect(userRepo.countUsers).toHaveBeenCalledWith({
                accountStatus: "active",
            });
            expect(userRepo.countUsers).toHaveBeenCalledWith({
                accountStatus: "pending_activation",
            });
            expect(userRepo.countUsers).toHaveBeenCalledWith({
                accountStatus: "suspended",
            });
            expect(userRepo.countUsers).toHaveBeenCalledWith({
                accountStatus: "blocked",
            });
            expect(restaurantRepo.countRestaurants).toHaveBeenCalledWith({});
            expect(restaurantRepo.countRestaurants).toHaveBeenCalledWith({
                adminStatus: "active",
            });
            expect(restaurantRepo.countRestaurants).toHaveBeenCalledWith({
                adminStatus: "suspended",
            });
            expect(restaurantRepo.countRestaurants).toHaveBeenCalledWith({
                isPublic: true,
            });
            expect(restaurantRepo.countRestaurants).toHaveBeenCalledWith({
                isPublic: false,
            });
            expect(orderRepo.getPlatformOrderStatusSummary).toHaveBeenCalled();
            expect(reviewRepo.getPlatformRatingSummary).toHaveBeenCalled();
        });

        it("should default empty order and review summaries to zero", async () => {
            orderRepo.getPlatformOrderStatusSummary.mockResolvedValueOnce([]);
            reviewRepo.getPlatformRatingSummary.mockResolvedValueOnce(null);

            const overview = await service.getOverview({});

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

        it("should reject overview filters before querying", async () => {
            await expect(
                service.getOverview({ limit: "10" })
            ).rejects.toMatchObject({
                status: 400,
                message: "Invalid dashboard filters",
            });
            expect(userRepo.countUsers).not.toHaveBeenCalled();
            expect(restaurantRepo.countRestaurants).not.toHaveBeenCalled();
            expect(orderRepo.getPlatformOrderStatusSummary).not.toHaveBeenCalled();
            expect(reviewRepo.getPlatformRatingSummary).not.toHaveBeenCalled();
        });
    });

    describe("listRestaurants", () => {
        it("should list restaurants with pagination and admin fields", async () => {
            restaurantRepo.countRestaurants.mockResolvedValue(1);

            const result = await service.listRestaurants({});

            expect(result.restaurants).toEqual([
                {
                    _id: restaurantId,
                    ownerId,
                    name: "Nubaria Grill",
                    description: "Local grilled food",
                    contactPhone: "+201012345678",
                    address,
                    logoUrl: null,
                    coverImageUrl: null,
                    adminStatus: "active",
                    isOpen: false,
                    isPublic: false,
                    approvalStatus: "pending",
                    suspendedAt: null,
                    suspensionReason: null,
                    createdAt: now,
                    updatedAt: now,
                },
            ]);
            expect(result.pagination).toEqual({ page: 1, limit: 20, total: 1 });
            expect(restaurantRepo.listRestaurantsForAdmin).toHaveBeenCalledWith(
                {},
                { skip: 0, limit: 20 }
            );
            expect(restaurantRepo.countRestaurants).toHaveBeenCalledWith({});
            expect(result.restaurants[0]).not.toHaveProperty("suspendedBy");
            expect(result.restaurants[0]).not.toHaveProperty("applicationId");
        });

        it("should build status, approval and pagination filters", async () => {
            restaurantRepo.countRestaurants.mockResolvedValue(15);

            await service.listRestaurants({
                status: "suspended",
                approval: "pending",
                page: "2",
                limit: "10",
            });

            const filter = {
                adminStatus: "suspended",
                isPublic: false,
            };
            expect(restaurantRepo.listRestaurantsForAdmin).toHaveBeenCalledWith(
                filter,
                { skip: 10, limit: 10 }
            );
            expect(restaurantRepo.countRestaurants).toHaveBeenCalledWith(filter);
        });

        it("should map approved restaurants to an approved approval status", async () => {
            restaurantRepo.listRestaurantsForAdmin.mockResolvedValue([
                makeRestaurant({ isPublic: true }),
            ]);

            const result = await service.listRestaurants({ approval: "approved" });

            expect(result.restaurants[0].approvalStatus).toBe("approved");
            expect(restaurantRepo.listRestaurantsForAdmin).toHaveBeenCalledWith(
                { isPublic: true },
                { skip: 0, limit: 20 }
            );
        });

        it("should reject invalid restaurant filters before querying", async () => {
            for (const query of [
                { status: "deleted" },
                { approval: "rejected" },
                { extra: "value" },
                { page: "0" },
                { limit: "51" },
            ]) {
                await expect(
                    service.listRestaurants(query)
                ).rejects.toMatchObject({
                    status: 400,
                    message: "Invalid restaurant filters",
                });
            }
            expect(restaurantRepo.listRestaurantsForAdmin).not.toHaveBeenCalled();
            expect(restaurantRepo.countRestaurants).not.toHaveBeenCalled();
        });
    });

    describe("updateRestaurantStatus", () => {
        it("should reject malformed restaurant ids", async () => {
            await expect(
                service.updateRestaurantStatus("not-an-id", adminId, {
                    action: "approve",
                })
            ).rejects.toMatchObject({
                status: 400,
                message: "Invalid restaurant id",
            });
            expect(restaurantRepo.updateRestaurant).not.toHaveBeenCalled();
            expect(emitNotification).not.toHaveBeenCalled();
        });

        it("should reject invalid status payloads before updating", async () => {
            for (const payload of [
                {},
                { action: "delete" },
                { action: "approve", reason: "Hygiene violation" },
                { action: "suspend", reason: "no" },
                { action: "approve", extra: true },
            ]) {
                await expect(
                    service.updateRestaurantStatus(
                        restaurantId.toString(),
                        adminId,
                        payload
                    )
                ).rejects.toMatchObject({
                    status: 400,
                    message: "Invalid restaurant status update",
                });
            }
            expect(restaurantRepo.updateRestaurant).not.toHaveBeenCalled();
        });

        it("should approve a pending active restaurant", async () => {
            restaurantRepo.updateRestaurant.mockResolvedValue(
                makeRestaurant({ isPublic: true })
            );

            const restaurant = await service.updateRestaurantStatus(
                restaurantId.toString(),
                adminId,
                { action: "approve" }
            );

            expect(restaurantRepo.updateRestaurant).toHaveBeenCalledWith(
                { _id: restaurantId.toString(), adminStatus: "active", isPublic: false },
                { $set: { isPublic: true } }
            );
            expect(restaurant.approvalStatus).toBe("approved");
            expect(restaurant).not.toHaveProperty("suspendedBy");
            expect(emitNotification).toHaveBeenCalledWith(
                expect.objectContaining({
                    recipientUserId: ownerId.toString(),
                    type: "restaurant_approved",
                    refType: "restaurant",
                    refId: restaurantId.toString(),
                })
            );
        });

        it("should refuse to approve an already approved restaurant", async () => {
            restaurantRepo.updateRestaurant.mockResolvedValue(null);
            restaurantRepo.getRestaurantById.mockResolvedValue(
                makeRestaurant({ isPublic: true })
            );

            await expect(
                service.updateRestaurantStatus(restaurantId.toString(), adminId, {
                    action: "approve",
                })
            ).rejects.toMatchObject({
                status: 409,
                message: "Restaurant is already approved",
            });
        });

        it("should refuse to approve a suspended restaurant", async () => {
            restaurantRepo.updateRestaurant.mockResolvedValue(null);
            restaurantRepo.getRestaurantById.mockResolvedValue(
                makeRestaurant({
                    adminStatus: "suspended",
                    isOpen: false,
                    suspensionReason: "Hygiene violation",
                })
            );

            await expect(
                service.updateRestaurantStatus(restaurantId.toString(), adminId, {
                    action: "approve",
                })
            ).rejects.toMatchObject({
                status: 409,
                message: "Suspended restaurants cannot be approved",
            });
        });

        it("should report a missing restaurant on approve", async () => {
            restaurantRepo.updateRestaurant.mockResolvedValue(null);
            restaurantRepo.getRestaurantById.mockResolvedValue(null);

            await expect(
                service.updateRestaurantStatus(restaurantId.toString(), adminId, {
                    action: "approve",
                })
            ).rejects.toMatchObject({
                status: 404,
                message: "Restaurant not found",
            });
        });

        it("should suspend an active restaurant and record the acting admin", async () => {
            restaurantRepo.updateRestaurant.mockResolvedValue(
                makeRestaurant({
                    adminStatus: "suspended",
                    isOpen: false,
                    suspendedBy: adminId,
                    suspensionReason: "Hygiene violation",
                })
            );

            const restaurant = await service.updateRestaurantStatus(
                restaurantId.toString(),
                adminId,
                { action: "suspend", reason: "Hygiene violation" }
            );

            expect(restaurantRepo.updateRestaurant).toHaveBeenCalledWith(
                { _id: restaurantId.toString(), adminStatus: "active" },
                {
                    $set: {
                        adminStatus: "suspended",
                        isOpen: false,
                        suspendedAt: expect.any(Date),
                        suspendedBy: adminId,
                        suspensionReason: "Hygiene violation",
                    },
                }
            );
            expect(restaurant.adminStatus).toBe("suspended");
            expect(restaurant.suspensionReason).toBe("Hygiene violation");
            expect(emitNotification).toHaveBeenCalledWith(
                expect.objectContaining({
                    recipientUserId: ownerId.toString(),
                    type: "restaurant_suspended",
                    message: expect.stringContaining("Hygiene violation"),
                })
            );
        });

        it("should suspend without a reason when none is provided", async () => {
            await service.updateRestaurantStatus(restaurantId.toString(), adminId, {
                action: "suspend",
            });

            const [, update] = restaurantRepo.updateRestaurant.mock.calls[0];
            expect(update.$set.suspensionReason).toBeNull();
        });

        it("should refuse to suspend an already suspended restaurant", async () => {
            restaurantRepo.updateRestaurant.mockResolvedValue(null);
            restaurantRepo.getRestaurantById.mockResolvedValue(
                makeRestaurant({ adminStatus: "suspended" })
            );

            await expect(
                service.updateRestaurantStatus(restaurantId.toString(), adminId, {
                    action: "suspend",
                })
            ).rejects.toMatchObject({
                status: 409,
                message: "Restaurant is already suspended",
            });
        });

        it("should report a missing restaurant on suspend", async () => {
            restaurantRepo.updateRestaurant.mockResolvedValue(null);
            restaurantRepo.getRestaurantById.mockResolvedValue(null);

            await expect(
                service.updateRestaurantStatus(restaurantId.toString(), adminId, {
                    action: "suspend",
                })
            ).rejects.toMatchObject({
                status: 404,
                message: "Restaurant not found",
            });
        });

        it("should activate a suspended restaurant while keeping it closed", async () => {
            restaurantRepo.updateRestaurant.mockResolvedValue(
                makeRestaurant({ adminStatus: "active", isOpen: false })
            );

            const restaurant = await service.updateRestaurantStatus(
                restaurantId.toString(),
                adminId,
                { action: "activate" }
            );

            expect(restaurantRepo.updateRestaurant).toHaveBeenCalledWith(
                { _id: restaurantId.toString(), adminStatus: "suspended" },
                {
                    $set: { adminStatus: "active", isOpen: false },
                    $unset: { suspendedAt: 1, suspendedBy: 1, suspensionReason: 1 },
                }
            );
            expect(restaurant.adminStatus).toBe("active");
            expect(restaurant.isOpen).toBe(false);
            expect(emitNotification).toHaveBeenCalledWith(
                expect.objectContaining({
                    recipientUserId: ownerId.toString(),
                    type: "restaurant_activated",
                })
            );
        });

        it("should refuse to activate a restaurant that is not suspended", async () => {
            restaurantRepo.updateRestaurant.mockResolvedValue(null);
            restaurantRepo.getRestaurantById.mockResolvedValue(makeRestaurant());

            await expect(
                service.updateRestaurantStatus(restaurantId.toString(), adminId, {
                    action: "activate",
                })
            ).rejects.toMatchObject({
                status: 409,
                message: "Restaurant is not suspended",
            });
        });

        it("should report a missing restaurant on activate", async () => {
            restaurantRepo.updateRestaurant.mockResolvedValue(null);
            restaurantRepo.getRestaurantById.mockResolvedValue(null);

            await expect(
                service.updateRestaurantStatus(restaurantId.toString(), adminId, {
                    action: "activate",
                })
            ).rejects.toMatchObject({
                status: 404,
                message: "Restaurant not found",
            });
        });
    });

    describe("listOrders", () => {
        it("should return platform orders with qr codes, issue flags and cents", async () => {
            const result = await service.listOrders({});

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
                buildOrderQrCode(makeOrder({ status: "completed" }))
            );
            for (const order of result.orders) {
                expect(order.qrCode).toContain(order._id.toString());
                expect(order.qrCode).not.toContain(customerId.toString());
                expect(order.totals.totalCents).toBe(1500);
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
            expect(result.orders[0]).not.toHaveProperty("customerEmail");
            expect(result.orders[0]).not.toHaveProperty("customerPhone");
        });

        it("should build platform-wide status, issue, date and pagination filters", async () => {
            await service.listOrders({
                status: "cancelled",
                issue: "true",
                from: "2026-06-01T00:00:00.000Z",
                to: "2026-06-30T23:59:59.000Z",
                page: "2",
                limit: "10",
            });

            const filter = {
                $and: [
                    { status: "cancelled" },
                    { status: { $in: ["cancelled", "rejected"] } },
                ],
                createdAt: {
                    $gte: new Date("2026-06-01T00:00:00.000Z"),
                    $lte: new Date("2026-06-30T23:59:59.000Z"),
                },
            };
            expect(orderRepo.listOrders).toHaveBeenCalledWith(filter, {
                skip: 10,
                limit: 10,
            });
            expect(orderRepo.countOrders).toHaveBeenCalledWith(filter);
            expect(filter).not.toHaveProperty("restaurantId");
        });

        it("should filter non-issue orders directly", async () => {
            await service.listOrders({ issue: "false" });

            expect(orderRepo.listOrders).toHaveBeenCalledWith(
                { status: { $nin: ["cancelled", "rejected"] } },
                { skip: 0, limit: 20 }
            );
        });

        it("should reject invalid order filters before querying", async () => {
            for (const query of [
                { status: "shipped" },
                { issue: "maybe" },
                { from: "bad-date" },
                { restaurantId: restaurantId.toString() },
                {
                    from: "2026-07-01T00:00:00.000Z",
                    to: "2026-06-01T00:00:00.000Z",
                },
            ]) {
                await expect(
                    service.listOrders(query)
                ).rejects.toMatchObject({
                    status: 400,
                    message: "Invalid order filters",
                });
            }
            expect(orderRepo.listOrders).not.toHaveBeenCalled();
            expect(orderRepo.countOrders).not.toHaveBeenCalled();
        });
    });
});
