const orderRepo = require("../order/order.repository");
const categoryRepo = require("../menu/menuCategory.repository");
const itemRepo = require("../menu/menuItem.repository");
const offerRepo = require("../offer/offer.repository");
const reviewRepo = require("../review/review.repository");
const { toOrderView } = require("../order/order.view");
const { orderStatusValues } = require("../order/order.validation");
const AppError = require("../../core/utils/AppError");
const {
    dashboardOverviewQuerySchema,
    dashboardOrdersQuerySchema,
    dashboardInsightsQuerySchema,
} = require("./ownerDashboard.validation");

const ISSUE_STATUSES = ["cancelled", "rejected"];
const ACTIVE_STATUSES = ["pending", "accepted", "preparing", "ready"];

const parseQuery = (schema, query, message) => {
    const parsed = schema.safeParse(query);
    if (!parsed.success) {
        throw new AppError(400, message);
    }

    return parsed.data;
};

const getOperatingMode = restaurant => {
    if (restaurant.adminStatus === "suspended") return "suspended";
    return restaurant.isOpen ? "open" : "closed";
};

const toRestaurantSummary = restaurant => ({
    _id: restaurant._id,
    name: restaurant.name,
    adminStatus: restaurant.adminStatus,
    isOpen: restaurant.isOpen,
    isPublic: restaurant.isPublic,
    operatingMode: getOperatingMode(restaurant),
    suspensionReason: restaurant.suspensionReason ?? null,
});

const getCatalogCounts = async restaurantId => {
    const [
        totalCategories,
        activeCategories,
        totalItems,
        availableItems,
        comboItems,
        totalOffers,
        activeOffers,
    ] = await Promise.all([
        categoryRepo.countCategories({ restaurantId }),
        categoryRepo.countCategories({ restaurantId, isActive: true }),
        itemRepo.countItems({ restaurantId }),
        itemRepo.countItems({ restaurantId, isAvailable: true }),
        itemRepo.countItems({ restaurantId, type: "combo" }),
        offerRepo.countOffers({ restaurantId }),
        offerRepo.countOffers({ restaurantId, isActive: true }),
    ]);

    return {
        categories: {
            total: totalCategories,
            active: activeCategories,
            inactive: totalCategories - activeCategories,
        },
        items: {
            total: totalItems,
            available: availableItems,
            unavailable: totalItems - availableItems,
            regular: totalItems - comboItems,
            combo: comboItems,
        },
        offers: {
            total: totalOffers,
            active: activeOffers,
            inactive: totalOffers - activeOffers,
        },
    };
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

const buildOrderFilter = (restaurantId, { status, issue, from, to }) => {
    const conditions = [];
    if (status) conditions.push({ status });
    if (issue === true) conditions.push({ status: { $in: ISSUE_STATUSES } });
    if (issue === false) conditions.push({ status: { $nin: ISSUE_STATUSES } });

    const filter = { restaurantId };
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

const toDashboardOrderView = order => {
    const issue = isIssueOrder(order);

    return {
        ...toOrderView(order),
        isIssue: issue,
        issueType: issue ? order.status : null,
    };
};

exports.getOverview = async (restaurant, query) => {
    parseQuery(
        dashboardOverviewQuerySchema,
        query,
        "Invalid dashboard filters"
    );

    const restaurantId = restaurant._id;
    const [catalog, statusRows, reviewRow] = await Promise.all([
        getCatalogCounts(restaurantId),
        orderRepo.getOrderStatusSummary(restaurantId),
        reviewRepo.getRatingSummary(restaurantId),
    ]);

    return {
        restaurant: toRestaurantSummary(restaurant),
        catalog,
        orders: buildOrderCounts(statusRows),
        revenue: buildRevenue(statusRows),
        reviews: formatReviewSummary(reviewRow),
    };
};

exports.listOrders = async (restaurant, query) => {
    const parsedQuery = parseQuery(
        dashboardOrdersQuerySchema,
        query,
        "Invalid dashboard order filters"
    );
    const { page, limit, ...filters } = parsedQuery;
    const filter = buildOrderFilter(restaurant._id, filters);

    const [orders, total, statusRows] = await Promise.all([
        orderRepo.listOrders(filter, { skip: (page - 1) * limit, limit }),
        orderRepo.countOrders(filter),
        orderRepo.getOrderStatusSummary(restaurant._id),
    ]);

    return {
        orders: orders.map(toDashboardOrderView),
        pagination: { page, limit, total },
        counts: buildOrderCounts(statusRows),
    };
};

exports.getInsights = async (restaurant, query) => {
    const { from, to, limit } = parseQuery(
        dashboardInsightsQuerySchema,
        query,
        "Invalid dashboard insight filters"
    );

    const aggregationOptions = {
        limit,
        ...(from && { from }),
        ...(to && { to }),
    };

    const [catalog, rows] = await Promise.all([
        getCatalogCounts(restaurant._id),
        orderRepo.getTopOrderedItems(restaurant._id, aggregationOptions),
    ]);

    return {
        catalog,
        topItems: rows.map(row => ({
            itemId: row.itemId,
            name: row.name,
            quantity: row.quantity,
            orderCount: row.orderCount,
            totalCents: row.totalCents,
        })),
        filters: {
            from: from || null,
            to: to || null,
            limit,
        },
    };
};
