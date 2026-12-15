const mongoose = require("mongoose");

const Order = require("./order.model");

const ISSUE_STATUSES = ["cancelled", "rejected"];

const buildDateMatch = (from, to) => {
    if (!from && !to) return null;

    return {
        ...(from && { $gte: from }),
        ...(to && { $lte: to }),
    };
};

exports.createOrder = async (data, session = null) => {
    const options = session ? { session } : {};
    const [order] = await Order.create([data], options);
    return order;
};

exports.getOrder = async filter => {
    return Order.findOne(filter).lean();
};

exports.listOrders = async (filter, { skip = 0, limit = 20 } = {}) => {
    return Order.find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean();
};

exports.countOrders = async filter => {
    return Order.countDocuments(filter);
};

exports.updateOrder = async (filter, update, session = null) => {
    const options = {
        returnDocument: "after",
        runValidators: true,
        ...(session && { session }),
    };

    return Order.findOneAndUpdate(filter, update, options).lean();
};

const aggregateOrderStatusSummary = async match => {
    return Order.aggregate([
        { $match: match },
        {
            $group: {
                _id: "$status",
                count: { $sum: 1 },
                totalCents: { $sum: "$totals.totalCents" },
            },
        },
    ]);
};

exports.getOrderStatusSummary = async (restaurantId, { from, to } = {}) => {
    const match = {
        restaurantId: new mongoose.Types.ObjectId(restaurantId),
    };
    const createdAt = buildDateMatch(from, to);
    if (createdAt) match.createdAt = createdAt;

    return aggregateOrderStatusSummary(match);
};

exports.getPlatformOrderStatusSummary = async () => {
    return aggregateOrderStatusSummary({});
};

exports.getTopOrderedItems = async (
    restaurantId,
    { from, to, limit = 5 } = {}
) => {
    const match = {
        restaurantId: new mongoose.Types.ObjectId(restaurantId),
        status: { $nin: ISSUE_STATUSES },
    };
    const createdAt = buildDateMatch(from, to);
    if (createdAt) match.createdAt = createdAt;

    return Order.aggregate([
        { $match: match },
        { $sort: { createdAt: -1 } },
        { $unwind: "$items" },
        {
            $group: {
                _id: "$items.itemId",
                name: { $first: "$items.name" },
                quantity: { $sum: "$items.quantity" },
                orderIds: { $addToSet: "$_id" },
                totalCents: {
                    $sum: {
                        $multiply: [
                            "$items.unitFinalPriceCents",
                            "$items.quantity",
                        ],
                    },
                },
            },
        },
        {
            $project: {
                _id: 0,
                itemId: "$_id",
                name: 1,
                quantity: 1,
                orderCount: { $size: "$orderIds" },
                totalCents: 1,
            },
        },
        { $sort: { quantity: -1, totalCents: -1, name: 1 } },
        { $limit: limit },
    ]);
};
