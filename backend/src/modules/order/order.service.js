const mongoose = require("mongoose");

const orderRepo = require("./order.repository");
const cartRepo = require("../cart/cart.repository");
const restaurantService = require("../restaurant/restaurant.service");
const restaurantRepo = require("../restaurant/restaurant.repository");
const { emitNotification } = require("../notification/notification.service");
const { toOrderView } = require("./order.view");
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

const buildCustomerScope = (restaurantId, user) => {
    if (restaurantId === undefined || restaurantId === null) {
        return { customerId: user._id };
    }

    if (!mongoose.Types.ObjectId.isValid(restaurantId)) {
        throw new AppError(400, "Invalid restaurant id");
    }

    return { restaurantId, customerId: user._id };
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
    return listOrders(buildCustomerScope(restaurantId, user), query);
};

exports.getMyOrder = async (restaurantId, user, orderId) => {
    assertObjectId(orderId);

    const order = await loadOrder({
        ...buildCustomerScope(restaurantId, user),
        _id: orderId,
    });

    return toOrderView(order);
};

exports.cancelMyOrder = async (restaurantId, user, orderId) => {
    assertObjectId(orderId);

    const scope = buildCustomerScope(restaurantId, user);
    const order = await loadOrder({ ...scope, _id: orderId });

    if (order.status !== "pending") {
        throw new AppError(409, "Order cannot be cancelled");
    }

    const updated = await orderRepo.updateOrder(
        { ...scope, _id: orderId, status: "pending" },
        { $set: { status: "cancelled", statusUpdatedAt: new Date() } }
    );
    if (!updated) throw new AppError(409, "Order cannot be cancelled");

    try {
        const restaurant = await restaurantRepo.getRestaurantById(updated.restaurantId);
        if (restaurant?.ownerId) {
            emitNotification({
                recipientUserId: restaurant.ownerId.toString(),
                type: "order_status_changed",
                title: "Order cancelled",
                message: `Order ${updated._id.toString()} was cancelled by the customer.`,
                refType: "order",
                refId: updated._id.toString(),
            });
        }
    } catch (error) {
        console.error("Notification delivery failed", error.message);
    }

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

    emitNotification({
        recipientUserId: updated.customerId.toString(),
        type: "order_status_changed",
        title: "Order status updated",
        message: `Your order is now ${status}.`,
        refType: "order",
        refId: updated._id.toString(),
    });

    return toOrderView(updated);
};
