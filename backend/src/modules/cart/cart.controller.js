const catchAsync = require("../../core/utils/catchAsync");
const cartService = require("./cart.service");

exports.createCart = catchAsync(async (req, res) => {
    const result = await cartService.createCart(
        req.params.restaurantId,
        req.user,
        req.body
    );

    return res.status(result.created ? 201 : 200).json({
        success: true,
        data: { cart: result.cart },
    });
});

exports.getMyCart = catchAsync(async (req, res) => {
    const cart = await cartService.getMyCart(req.params.restaurantId, req.user);

    return res.status(200).json({
        success: true,
        data: { cart },
    });
});

exports.addItem = catchAsync(async (req, res) => {
    const cart = await cartService.addItem(
        req.params.restaurantId,
        req.user,
        req.body
    );

    return res.status(200).json({
        success: true,
        data: { cart },
    });
});

exports.updateItemQuantity = catchAsync(async (req, res) => {
    const cart = await cartService.updateItemQuantity(
        req.params.restaurantId,
        req.user,
        req.params.itemId,
        req.body.quantity
    );

    return res.status(200).json({
        success: true,
        data: { cart },
    });
});

exports.removeItem = catchAsync(async (req, res) => {
    await cartService.removeItem(
        req.params.restaurantId,
        req.user,
        req.params.itemId
    );

    return res.status(204).end();
});

exports.shareCart = catchAsync(async (req, res) => {
    const cart = await cartService.shareCart(
        req.params.restaurantId,
        req.user
    );

    return res.status(200).json({
        success: true,
        data: { cart },
    });
});

exports.getSharedCart = catchAsync(async (req, res) => {
    const cart = await cartService.getSharedCart(
        req.params.restaurantId,
        req.user,
        req.params.shareToken
    );

    return res.status(200).json({
        success: true,
        data: { cart },
    });
});

exports.joinSharedCart = catchAsync(async (req, res) => {
    const cart = await cartService.joinSharedCart(
        req.params.restaurantId,
        req.user,
        req.params.shareToken
    );

    return res.status(200).json({
        success: true,
        data: { cart },
    });
});

exports.addSharedItem = catchAsync(async (req, res) => {
    const cart = await cartService.addSharedItem(
        req.params.restaurantId,
        req.user,
        req.params.shareToken,
        req.body
    );

    return res.status(200).json({
        success: true,
        data: { cart },
    });
});

exports.updateSharedItemQuantity = catchAsync(async (req, res) => {
    const cart = await cartService.updateSharedItemQuantity(
        req.params.restaurantId,
        req.user,
        req.params.shareToken,
        req.params.itemId,
        req.body.quantity
    );

    return res.status(200).json({
        success: true,
        data: { cart },
    });
});

exports.removeSharedItem = catchAsync(async (req, res) => {
    await cartService.removeSharedItem(
        req.params.restaurantId,
        req.user,
        req.params.shareToken,
        req.params.itemId
    );

    return res.status(204).end();
});

exports.checkout = catchAsync(async (req, res) => {
    const summary = await cartService.checkout(
        req.params.restaurantId,
        req.user
    );

    return res.status(200).json({
        success: true,
        data: { summary },
    });
});
