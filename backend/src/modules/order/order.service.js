const mongoose = require("mongoose");

const orderRepo = require("./order.repository");
const cartRepo = require("../cart/cart.repository");
const restaurantService = require("../restaurant/restaurant.service");
const AppError = require("../../core/utils/AppError");
const { orderListQuerySchema } = require("./order.validation");

const STATUS_TRANSITIONS = {
    pending: ["accepted", "cancelled", "rejected"],
    accepted: ["preparing", "cancelled"],
    preparing: ["ready", "cancelled"],
    ready: ["completed"],
    completed: [],
    cancelled: [],
    rejected: [],
};

const assertObjectId = id => {
    if (!mongoose.Types.ObjectId.isValid(id)) {
        throw new AppError(400, "Invalid order id");
    }
};

const parseListQuery = query => {
    const parsed = orderListQuerySchema.safeParse(query);
    if (!parsed.success) {
        throw new AppError(400, "Invalid order filters");
    }

    return parsed.data;
};

const sumLines = (items, field) =>
    items.reduce((total, item) => total + item[field], 0);

const buildLineSnapshots = items =>
    items.map(item => ({
        itemId: item.itemId,
        participantId: item.participantId,
        name: item.name,
        quantity: item.quantity,
        unitOriginalPriceCents: item.unitOriginalPriceCents,
        unitDiscountCents: item.unitDiscountCents,
        unitFinalPriceCents: item.unitFinalPriceCents,
        offerId: item.offerId || null,
        offerTitle: item.offerTitle || null,
    }));

const buildParticipantSnapshots = (participants, items) =>
    participants.map(participant => {
        const ownItems = items.filter(
            item => item.participantId.toString() === participant.userId.toString()
        );

        return {
            userId: participant.userId,
            itemCount: ownItems.length,
            quantity: sumLines(ownItems, "quantity"),
            subtotalCents: ownItems.reduce(
                (total, item) =>
                    total + item.unitOriginalPriceCents * item.quantity,
                0
            ),
            discountCents: ownItems.reduce(
                (total, item) => total + item.unitDiscountCents * item.quantity,
                0
            ),
            totalCents: ownItems.reduce(
                (total, item) => total + item.unitFinalPriceCents * item.quantity,
                0
            ),
        };
    });

const buildOrderSnapshot = cart => {
    const items = buildLineSnapshots(cart.items || []);
    const participants = buildParticipantSnapshots(
        cart.participants || [],
        items
    );

    return {
        isGroup: cart.isGroup,
        items,
        participants,
        totals: {
            itemCount: items.length,
            quantity: sumLines(items, "quantity"),
            subtotalCents: items.reduce(
                (total, item) =>
                    total + item.unitOriginalPriceCents * item.quantity,
                0
            ),
            discountCents: items.reduce(
                (total, item) => total + item.unitDiscountCents * item.quantity,
                0
            ),
            totalCents: items.reduce(
                (total, item) => total + item.unitFinalPriceCents * item.quantity,
                0
            ),
        },
    };
};

const toOrderView = order => ({
    _id: order._id,
    restaurantId: order.restaurantId,
    customerId: order.customerId,
    cartId: order.cartId,
    status: order.status,
    isGroup: order.isGroup,
    items: (order.items || []).map(item => ({
        itemId: item.itemId,
        participantId: item.participantId,
        name: item.name,
        quantity: item.quantity,
        unitOriginalPriceCents: item.unitOriginalPriceCents,
        unitDiscountCents: item.unitDiscountCents,
        unitFinalPriceCents: item.unitFinalPriceCents,
        lineOriginalPriceCents: item.unitOriginalPriceCents * item.quantity,
        lineDiscountCents: item.unitDiscountCents * item.quantity,
        lineFinalPriceCents: item.unitFinalPriceCents * item.quantity,
        offer: item.offerId
            ? { _id: item.offerId, title: item.offerTitle }
            : null,
    })),
    participants: (order.participants || []).map(participant => ({
        userId: participant.userId,
        itemCount: participant.itemCount,
        quantity: participant.quantity,
        subtotalCents: participant.subtotalCents,
        discountCents: participant.discountCents,
        totalCents: participant.totalCents,
    })),
    totals: {
        itemCount: order.totals.itemCount,
        quantity: order.totals.quantity,
        subtotalCents: order.totals.subtotalCents,
        discountCents: order.totals.discountCents,
        totalCents: order.totals.totalCents,
    },
    statusUpdatedAt: order.statusUpdatedAt,
    createdAt: order.createdAt,
    updatedAt: order.updatedAt,
});

const assertLockedCart = cart => {
    if (cart.status === "checked_out") {
        throw new AppError(409, "Cart is already checked out");
    }
    if (cart.status !== "locked") {
        throw new AppError(409, "Cart is not locked");
    }
};

const listOrders = async (filter, query) => {
    const { status, page, limit } = parseListQuery(query);
    const scopedFilter = { ...filter, ...(status && { status }) };

    const [orders, total] = await Promise.all([
        orderRepo.listOrders(scopedFilter, { skip: (page - 1) * limit, limit }),
        orderRepo.countOrders(scopedFilter),
    ]);

    return {
        orders: orders.map(toOrderView),
        pagination: { page, limit, total },
    };
};

const loadOrder = async filter => {
    const order = await orderRepo.getOrder(filter);
    if (!order) throw new AppError(404, "Order not found");

    return order;
};

exports.createOrder = async (restaurantId, user) => {
    await restaurantService.getPublicRestaurant(restaurantId);

    const cart = await cartRepo.getCartForOwner(restaurantId, user._id);
    if (!cart) throw new AppError(404, "Cart not found");

    assertLockedCart(cart);
    if (!cart.items || cart.items.length === 0) {
        throw new AppError(400, "Cart is empty");
    }

    const snapshot = buildOrderSnapshot(cart);

    const checkedOut = await cartRepo.updateCart(
        { _id: cart._id, status: "locked" },
        { $set: { status: "checked_out" } }
    );
    if (!checkedOut) throw new AppError(409, "Cart is not locked");

    let order;
    try {
        order = await orderRepo.createOrder({
            restaurantId,
            customerId: user._id,
            cartId: cart._id,
            ...snapshot,
        });
    } catch (error) {
        await cartRepo.updateCart(
            { _id: cart._id, status: "checked_out" },
            { $set: { status: "locked" } }
        );
        throw error;
    }

    return toOrderView(order);
};

exports.listMyOrders = async (restaurantId, user, query) => {
    return listOrders({ restaurantId, customerId: user._id }, query);
};

exports.getMyOrder = async (restaurantId, user, orderId) => {
    assertObjectId(orderId);

    const order = await loadOrder({
        _id: orderId,
        restaurantId,
        customerId: user._id,
    });

    return toOrderView(order);
};

exports.cancelMyOrder = async (restaurantId, user, orderId) => {
    assertObjectId(orderId);

    const order = await loadOrder({
        _id: orderId,
        restaurantId,
        customerId: user._id,
    });

    if (order.status !== "pending") {
        throw new AppError(409, "Order cannot be cancelled");
    }

    const updated = await orderRepo.updateOrder(
        { _id: orderId, customerId: user._id, status: order.status },
        { $set: { status: "cancelled", statusUpdatedAt: new Date() } }
    );
    if (!updated) throw new AppError(409, "Order cannot be cancelled");

    return toOrderView(updated);
};

exports.listRestaurantOrders = async (restaurant, query) => {
    return listOrders({ restaurantId: restaurant._id }, query);
};

exports.getRestaurantOrder = async (restaurant, orderId) => {
    assertObjectId(orderId);

    const order = await loadOrder({
        _id: orderId,
        restaurantId: restaurant._id,
    });

    return toOrderView(order);
};

exports.updateOrderStatus = async (restaurant, orderId, status) => {
    assertObjectId(orderId);

    const order = await loadOrder({
        _id: orderId,
        restaurantId: restaurant._id,
    });

    if (!STATUS_TRANSITIONS[order.status].includes(status)) {
        throw new AppError(409, "Invalid order status transition");
    }

    const updated = await orderRepo.updateOrder(
        { _id: orderId, restaurantId: restaurant._id, status: order.status },
        { $set: { status, statusUpdatedAt: new Date() } }
    );
    if (!updated) throw new AppError(409, "Order status changed");

    return toOrderView(updated);
};
