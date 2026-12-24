const Cart = require("./cart.model");

exports.createCart = async (data, session = null) => {
    const options = session ? { session } : {};
    const [cart] = await Cart.create([data], options);
    return cart;
};

exports.getCartForOwner = async (restaurantId, ownerId) => {
    return Cart.findOne({ restaurantId, ownerId })
        .sort({ createdAt: -1 })
        .lean();
};

exports.getActiveCartForOwner = async (restaurantId, ownerId) => {
    return Cart.findOne({ restaurantId, ownerId, status: "active" }).lean();
};

exports.getCartByShareToken = async (restaurantId, shareToken) => {
    return Cart.findOne({ restaurantId, shareToken }).lean();
};

exports.updateCart = async (filter, update, session = null) => {
    const options = {
        returnDocument: "after",
        runValidators: true,
        ...(session && { session }),
    };

    return Cart.findOneAndUpdate(filter, update, options).lean();
};
