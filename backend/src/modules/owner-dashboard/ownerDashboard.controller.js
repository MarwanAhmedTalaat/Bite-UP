const catchAsync = require("../../core/utils/catchAsync");
const service = require("./ownerDashboard.service");

exports.getOverview = catchAsync(async (req, res) => {
    const overview = await service.getOverview(req.restaurant, req.query);

    return res.status(200).json({
        success: true,
        data: { overview },
    });
});

exports.listOrders = catchAsync(async (req, res) => {
    const { orders, pagination, counts } = await service.listOrders(
        req.restaurant,
        req.query
    );

    return res.status(200).json({
        success: true,
        results: orders.length,
        data: { orders, pagination, counts },
    });
});

exports.getInsights = catchAsync(async (req, res) => {
    const insights = await service.getInsights(req.restaurant, req.query);

    return res.status(200).json({
        success: true,
        data: { insights },
    });
});
