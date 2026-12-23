const catchAsync = require("../../core/utils/catchAsync");
const service = require("./adminDashboard.service");

exports.getOverview = catchAsync(async (req, res) => {
    const overview = await service.getOverview(req.query);

    return res.status(200).json({
        success: true,
        data: { overview },
    });
});

exports.listRestaurants = catchAsync(async (req, res) => {
    const { restaurants, pagination } = await service.listRestaurants(req.query);

    return res.status(200).json({
        success: true,
        results: restaurants.length,
        data: { restaurants, pagination },
    });
});

exports.updateRestaurantStatus = catchAsync(async (req, res) => {
    const restaurant = await service.updateRestaurantStatus(
        req.params.restaurantId,
        req.user._id,
        req.body
    );

    return res.status(200).json({
        success: true,
        data: { restaurant },
    });
});

exports.listOrders = catchAsync(async (req, res) => {
    const { orders, pagination, counts } = await service.listOrders(req.query);

    return res.status(200).json({
        success: true,
        results: orders.length,
        data: { orders, pagination, counts },
    });
});
