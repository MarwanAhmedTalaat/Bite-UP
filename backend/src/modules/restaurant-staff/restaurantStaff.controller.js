const catchAsync = require("../../core/utils/catchAsync");
const service = require("./restaurantStaff.service");

exports.addStaffMember = catchAsync(async (req, res) => {
    const staffMember = await service.addStaffMember(req.restaurant, req.body);

    return res.status(201).json({
        success: true,
        data: { staffMember },
    });
});

exports.listStaffMembers = catchAsync(async (req, res) => {
    const staffMembers = await service.listStaffMembers(req.restaurant);

    return res.status(200).json({
        success: true,
        results: staffMembers.length,
        data: { staffMembers },
    });
});

exports.updateStaffMember = catchAsync(async (req, res) => {
    const staffMember = await service.updateStaffMember(
        req.restaurant,
        req.params.staffId,
        req.body
    );

    return res.status(200).json({
        success: true,
        data: { staffMember },
    });
});

exports.removeStaffMember = catchAsync(async (req, res) => {
    await service.removeStaffMember(req.restaurant, req.params.staffId);

    return res.status(204).end();
});
