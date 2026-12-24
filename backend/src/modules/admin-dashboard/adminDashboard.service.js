const mongoose = require("mongoose");

const userRepo = require("../user/user.repository");
const restaurantRepo = require("../restaurant/restaurant.repository");
const orderRepo = require("../order/order.repository");
const reviewRepo = require("../review/review.repository");
const { toOrderView } = require("../order/order.view");
const { orderStatusValues } = require("../order/order.validation");
const AppError = require("../../core/utils/AppError");
const { emitNotification } = require("../notification/notification.service");
const {
    adminOverviewQuerySchema,
    adminRestaurantsQuerySchema,
    adminRestaurantStatusSchema,
    adminOrdersQuerySchema,
} = require("./adminDashboard.validation");

const USER_ROLES = ["customer", "owner", "admin"];
const USER_STATUSES = ["active", "pending_activation", "suspended", "blocked"];
const ISSUE_STATUSES = ["cancelled", "rejected"];
const ACTIVE_STATUSES = ["pending", "accepted", "preparing", "ready"];

const parse = (schema, payload, message) => {
    const parsed = schema.safeParse(payload);
    if (!parsed.success) {
        throw new AppError(400, message);
    }

    return parsed.data;
};

const assertObjectId = id => {
    if (!mongoose.Types.ObjectId.isValid(id)) {
        throw new AppError(400, "Invalid restaurant id");
    }
};

const toStatusTotals = rows => {
    const totals = {};
    for (const status of orderStatusValues) {
        totals[status] = { count: 0, totalCents: 0 };
    }
    for (const row of rows) {
        if (totals[row._id]) {
            totals[row._id] = {
                count: row.count,
                totalCents: row.totalCents,
            };
        }
    }

    return totals;
};

const buildOrderCounts = rows => {
    const totals = toStatusTotals(rows);
    const byStatus = {};
    for (const status of orderStatusValues) {
        byStatus[status] = totals[status].count;
    }

    const sumCounts = statuses =>
        statuses.reduce((sum, status) => sum + byStatus[status], 0);

    return {
        total: sumCounts(orderStatusValues),
        byStatus,
        completed: byStatus.completed,
        active: sumCounts(ACTIVE_STATUSES),
        issue: sumCounts(ISSUE_STATUSES),
    };
};

const buildRevenue = rows => {
    const totals = toStatusTotals(rows);
    const sumCents = statuses =>
        statuses.reduce((sum, status) => sum + totals[status].totalCents, 0);

    const completedTotalCents = totals.completed.totalCents;
    const completedCount = totals.completed.count;

    return {
        completedTotalCents,
        activeTotalCents: sumCents(ACTIVE_STATUSES),
        issueTotalCents: sumCents(ISSUE_STATUSES),
        totalOrderedCents: sumCents(orderStatusValues),
        averageCompletedOrderCents:
            completedCount > 0
                ? Math.round(completedTotalCents / completedCount)
                : 0,
    };
};

const formatReviewSummary = row => {
    if (!row) return { averageRating: 0, reviewCount: 0 };

    return {
        averageRating: Math.round(row.averageRating * 100) / 100,
        reviewCount: row.reviewCount,
    };
};

const toRestaurantAdminView = restaurant => ({
    _id: restaurant._id,
    ownerId: restaurant.ownerId,
    name: restaurant.name,
    description: restaurant.description,
    contactPhone: restaurant.contactPhone,
    address: restaurant.address,
    logoUrl: restaurant.logoUrl ?? null,
    coverImageUrl: restaurant.coverImageUrl ?? null,
    adminStatus: restaurant.adminStatus,
    isOpen: restaurant.isOpen,
    isPublic: restaurant.isPublic,
    approvalStatus: restaurant.isPublic ? "approved" : "pending",
    suspendedAt: restaurant.suspendedAt ?? null,
    suspensionReason: restaurant.suspensionReason ?? null,
    createdAt: restaurant.createdAt,
    updatedAt: restaurant.updatedAt,
});

const buildRestaurantFilter = ({ status, approval }) => {
    const filter = {};
    if (status) filter.adminStatus = status;
    if (approval) filter.isPublic = approval === "approved";
    return filter;
};

const notifyRestaurantStatus = (restaurant, action, reason) => {
    if (action === "approve") {
        emitNotification({
            recipientUserId: restaurant.ownerId.toString(),
            type: "restaurant_approved",
            title: "Restaurant approved",
            message: `Your restaurant "${restaurant.name}" is approved and visible to customers.`,
            refType: "restaurant",
            refId: restaurant._id.toString(),
        });
        return;
    }

    if (action === "suspend") {
        emitNotification({
            recipientUserId: restaurant.ownerId.toString(),
            type: "restaurant_suspended",
            title: "Restaurant suspended",
            message: reason
                ? `Your restaurant "${restaurant.name}" was suspended. Reason: ${reason.trim()}`
                : `Your restaurant "${restaurant.name}" was suspended.`,
            refType: "restaurant",
            refId: restaurant._id.toString(),
        });
        return;
    }

    emitNotification({
        recipientUserId: restaurant.ownerId.toString(),
        type: "restaurant_activated",
        title: "Restaurant activated",
        message: `Your restaurant "${restaurant.name}" is active again.`,
        refType: "restaurant",
        refId: restaurant._id.toString(),
    });
};

const resolveStatusFailure = async (
    restaurantId,
    conflictMessage,
    { rejectSuspended = false } = {}
) => {
    const existing = await restaurantRepo.getRestaurantById(restaurantId);

    if (!existing) throw new AppError(404, "Restaurant not found");
    if (rejectSuspended && existing.adminStatus === "suspended") {
        throw new AppError(409, "Suspended restaurants cannot be approved");
    }
    throw new AppError(409, conflictMessage);
};

const buildOrderFilter = ({ status, issue, from, to }) => {
    const conditions = [];
    if (status) conditions.push({ status });
    if (issue === true) conditions.push({ status: { $in: ISSUE_STATUSES } });
    if (issue === false) conditions.push({ status: { $nin: ISSUE_STATUSES } });

    const filter = {};
    if (conditions.length === 1) Object.assign(filter, conditions[0]);
    if (conditions.length > 1) filter.$and = conditions;

    if (from || to) {
        filter.createdAt = {
            ...(from && { $gte: from }),
            ...(to && { $lte: to }),
        };
    }

    return filter;
};

const isIssueOrder = order => ISSUE_STATUSES.includes(order.status);

const toAdminOrderView = order => {
    const issue = isIssueOrder(order);

    return {
        ...toOrderView(order),
        isIssue: issue,
        issueType: issue ? order.status : null,
    };
};

exports.getOverview = async query => {
    parse(adminOverviewQuerySchema, query, "Invalid dashboard filters");

    const [
        totalUsers,
        customerUsers,
        ownerUsers,
        adminUsers,
        activeUsers,
        pendingUsers,
        suspendedUsers,
        blockedUsers,
        totalRestaurants,
        activeRestaurants,
        suspendedRestaurants,
        approvedRestaurants,
        pendingRestaurants,
        statusRows,
        reviewRow,
    ] = await Promise.all([
        userRepo.countUsers({}),
        userRepo.countUsers({ role: "customer" }),
        userRepo.countUsers({ role: "owner" }),
        userRepo.countUsers({ role: "admin" }),
        userRepo.countUsers({ accountStatus: "active" }),
        userRepo.countUsers({ accountStatus: "pending_activation" }),
        userRepo.countUsers({ accountStatus: "suspended" }),
        userRepo.countUsers({ accountStatus: "blocked" }),
        restaurantRepo.countRestaurants({}),
        restaurantRepo.countRestaurants({ adminStatus: "active" }),
        restaurantRepo.countRestaurants({ adminStatus: "suspended" }),
        restaurantRepo.countRestaurants({ isPublic: true }),
        restaurantRepo.countRestaurants({ isPublic: false }),
        orderRepo.getPlatformOrderStatusSummary(),
        reviewRepo.getPlatformRatingSummary(),
    ]);

    const byRole = {};
    for (const role of USER_ROLES) {
        byRole[role] = { customer: customerUsers, owner: ownerUsers, admin: adminUsers }[role];
    }

    const byStatus = {};
    for (const status of USER_STATUSES) {
        byStatus[status] = {
            active: activeUsers,
            pending_activation: pendingUsers,
            suspended: suspendedUsers,
            blocked: blockedUsers,
        }[status];
    }

    return {
        users: {
            total: totalUsers,
            byRole,
            byStatus,
        },
        restaurants: {
            total: totalRestaurants,
            byStatus: {
                active: activeRestaurants,
                suspended: suspendedRestaurants,
            },
            byApproval: {
                pending: pendingRestaurants,
                approved: approvedRestaurants,
            },
        },
        orders: buildOrderCounts(statusRows),
        revenue: buildRevenue(statusRows),
        reviews: formatReviewSummary(reviewRow),
    };
};

exports.listRestaurants = async query => {
    const { page, limit, ...filters } = parse(
        adminRestaurantsQuerySchema,
        query,
        "Invalid restaurant filters"
    );
    const filter = buildRestaurantFilter(filters);

    const [restaurants, total] = await Promise.all([
        restaurantRepo.listRestaurantsForAdmin(filter, {
            skip: (page - 1) * limit,
            limit,
        }),
        restaurantRepo.countRestaurants(filter),
    ]);

    return {
        restaurants: restaurants.map(toRestaurantAdminView),
        pagination: { page, limit, total },
    };
};

exports.updateRestaurantStatus = async (restaurantId, adminId, data) => {
    assertObjectId(restaurantId);
    const { action, reason } = parse(
        adminRestaurantStatusSchema,
        data,
        "Invalid restaurant status update"
    );

    if (action === "approve") {
        const restaurant = await restaurantRepo.updateRestaurant(
            { _id: restaurantId, adminStatus: "active", isPublic: false },
            { $set: { isPublic: true } }
        );
        if (!restaurant) {
            await resolveStatusFailure(
                restaurantId,
                "Restaurant is already approved",
                { rejectSuspended: true }
            );
        }

        notifyRestaurantStatus(restaurant, action);
        return toRestaurantAdminView(restaurant);
    }

    if (action === "suspend") {
        const restaurant = await restaurantRepo.updateRestaurant(
            { _id: restaurantId, adminStatus: "active" },
            {
                $set: {
                    adminStatus: "suspended",
                    isOpen: false,
                    suspendedAt: new Date(),
                    suspendedBy: adminId,
                    suspensionReason: reason ? reason.trim() : null,
                },
            }
        );
        if (!restaurant) {
            await resolveStatusFailure(restaurantId, "Restaurant is already suspended");
        }

        notifyRestaurantStatus(restaurant, action, reason);
        return toRestaurantAdminView(restaurant);
    }

    const restaurant = await restaurantRepo.updateRestaurant(
        { _id: restaurantId, adminStatus: "suspended" },
        {
            $set: { adminStatus: "active", isOpen: false },
            $unset: { suspendedAt: 1, suspendedBy: 1, suspensionReason: 1 },
        }
    );
    if (!restaurant) {
        await resolveStatusFailure(restaurantId, "Restaurant is not suspended");
    }

    notifyRestaurantStatus(restaurant, action);
    return toRestaurantAdminView(restaurant);
};

exports.listOrders = async query => {
    const { page, limit, ...filters } = parse(
        adminOrdersQuerySchema,
        query,
        "Invalid order filters"
    );
    const filter = buildOrderFilter(filters);

    const [orders, total, statusRows] = await Promise.all([
        orderRepo.listOrders(filter, { skip: (page - 1) * limit, limit }),
        orderRepo.countOrders(filter),
        orderRepo.getPlatformOrderStatusSummary(),
    ]);

    return {
        orders: orders.map(toAdminOrderView),
        pagination: { page, limit, total },
        counts: buildOrderCounts(statusRows),
    };
};
