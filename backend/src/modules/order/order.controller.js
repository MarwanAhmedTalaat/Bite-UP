const catchAsync = require("../../core/utils/catchAsync");
const orderService = require("./order.service");

exports.createOrder = catchAsync(async (req, res) => {
    const order = await orderService.createOrder(
        req.params.restaurantId,
        req.user
    );

    return res.status(201).json({
        success: true,
        data: { order },
    });
});

exports.listMyOrders = catchAsync(async (req, res) => {
    const { orders, pagination } = await orderService.listMyOrders(
        req.params.restaurantId,
        req.user,
        req.query
    );

    return res.status(200).json({
        success: true,
        results: orders.length,
        data: { orders, pagination },
    });
});

exports.getMyOrder = catchAsync(async (req, res) => {
    const order = await orderService.getMyOrder(
        req.params.restaurantId,
        req.user,
        req.params.orderId
    );

    return res.status(200).json({
        success: true,
        data: { order },
    });
});

exports.cancelMyOrder = catchAsync(async (req, res) => {
    const order = await orderService.cancelMyOrder(
        req.params.restaurantId,
        req.user,
        req.params.orderId
    );

    return res.status(200).json({
        success: true,
        data: { order },
    });
});

exports.listRestaurantOrders = catchAsync(async (req, res) => {
    const { orders, pagination } = await orderService.listRestaurantOrders(
        req.restaurant,
        req.query
    );

    return res.status(200).json({
        success: true,
        results: orders.length,
        data: { orders, pagination },
    });
});

exports.getRestaurantOrder = catchAsync(async (req, res) => {
    const order = await orderService.getRestaurantOrder(
        req.restaurant,
        req.params.orderId
    );

    return res.status(200).json({
        success: true,
        data: { order },
    });
});

exports.updateOrderStatus = catchAsync(async (req, res) => {
    const order = await orderService.updateOrderStatus(
        req.restaurant,
        req.params.orderId,
        req.body.status
    );

    return res.status(200).json({
        success: true,
        data: { order },
    });
});
