const Order = require("./order.model");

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
