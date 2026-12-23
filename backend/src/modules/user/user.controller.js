const userService = require("./user.service.js");
const catchAsync = require("../../core/utils/catchAsync.js");

exports.getMe = catchAsync(async (req, res) => {
    const user = await userService.getMyProfile(req.user._id);
    res.status(200).json({
        status: "success",
        data: { user } 
    });
});

exports.updateMe = catchAsync(async (req, res) => {
    const user = await userService.updateMe(req.user._id, req.body);
    res.status(200).json({
        status: "success",
        data: { user }
    })
});

exports.createAvatarUploadUrl = catchAsync(async (req, res) => {
    const result = await userService.createAvatarUploadUrl(req.user._id, req.body);
    res.status(200).json({
        status: "success",
        data: result,
    });
});

exports.getUser = catchAsync(async (req, res) => {
    const user = await userService.getUser(req.params.id);
    res.status(200).json({
        status: "success",
        data: { user } 
    });
});

exports.getAllUsers = catchAsync(async (req, res) => {
    const { users, pagination } = await userService.getAllUsers(req.query);
    res.status(200).json({
        status: "success",
        results: users.length,
        data: { users, pagination }
    });
})

exports.updateUser = catchAsync(async (req, res) => {
    const user = await userService.updateUserByAdmin(req.params.id, req.body);
    res.status(200).json({
        status: "success",
        data: { user }
    })
});

exports.deleteUser = catchAsync(async (req, res) => {
    await userService.deleteUser(req.params.id);
    res.status(204).end();
});
