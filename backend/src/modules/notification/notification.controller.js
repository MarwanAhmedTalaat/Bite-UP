const catchAsync = require("../../core/utils/catchAsync");
const service = require("./notification.service");

exports.listNotifications = catchAsync(async (req, res) => {
    const { notifications, pagination, unreadCount } =
        await service.listNotifications(req.user._id, req.query);

    return res.status(200).json({
        success: true,
        results: notifications.length,
        data: { notifications, pagination, unreadCount },
    });
});

exports.markNotificationRead = catchAsync(async (req, res) => {
    const notification = await service.markNotificationRead(
        req.params.id,
        req.user._id
    );

    return res.status(200).json({
        success: true,
        data: { notification },
    });
});

exports.markAllNotificationsRead = catchAsync(async (req, res) => {
    const result = await service.markAllNotificationsRead(req.user._id);

    return res.status(200).json({
        success: true,
        data: result,
    });
});
