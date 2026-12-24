const catchAsync = require("../../core/utils/catchAsync");
const service = require("./restaurant.service");

exports.listPublicRestaurants = catchAsync(async (req, res) => {
    const { restaurants, pagination } = await service.listPublicRestaurants(req.query);

    return res.status(200).json({
        success: true,
        results: restaurants.length,
        data: { restaurants, pagination },
    });
});

exports.getPublicRestaurant = catchAsync(async (req, res) => {
    const restaurant = await service.getPublicRestaurant(req.params.restaurantId);

    return res.status(200).json({
        success: true,
        data: { restaurant },
    });
});

exports.getMyRestaurants = catchAsync(async (req, res) => {
    const restaurants = await service.getMyRestaurants(req.user._id);

    return res.status(200).json({
        success: true,
        results: restaurants.length,
        data: { restaurants },
    });
});

exports.updateMyRestaurant = catchAsync(async (req, res) => {
    const restaurant = await service.updateMyRestaurant(
        req.restaurant._id,
        req.user._id,
        req.body
    );

    return res.status(200).json({
        success: true,
        data: { restaurant },
    });
});

exports.createImageUploadUrl = catchAsync(async (req, res) => {
    const result = await service.createImageUploadUrl(req.restaurant, req.body);

    return res.status(200).json({
        success: true,
        data: result,
    });
});

exports.setAvailability = catchAsync(async (req, res) => {
    const restaurant = await service.setAvailability(
        req.restaurant._id,
        req.body.isOpen
    );

    return res.status(200).json({
        success: true,
        data: { restaurant },
    });
});

exports.suspendRestaurant = catchAsync(async (req, res) => {
    const restaurant = await service.suspendRestaurant(
        req.params.restaurantId,
        req.user._id,
        req.body.reason
    );

    return res.status(200).json({
        success: true,
        data: { restaurant },
    });
});

exports.reactivateRestaurant = catchAsync(async (req, res) => {
    const restaurant = await service.reactivateRestaurant(req.params.restaurantId);

    return res.status(200).json({
        success: true,
        data: { restaurant },
    });
});
