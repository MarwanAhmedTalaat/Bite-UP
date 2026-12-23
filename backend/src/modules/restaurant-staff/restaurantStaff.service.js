const mongoose = require("mongoose");

const staffRepo = require("./restaurantStaff.repository");
const userRepo = require("../user/user.repository");
const AppError = require("../../core/utils/AppError");

const UPDATABLE_FIELDS = ["role", "isActive"];

exports.addStaffMember = async (restaurant, data) => {
    const { userId, role } = data;

    if (!mongoose.Types.ObjectId.isValid(userId)) {
        throw new AppError(400, "Invalid user id");
    }
    const targetUserId = new mongoose.Types.ObjectId(userId);

    if (targetUserId.toString() === restaurant.ownerId.toString()) {
        throw new AppError(400, "Restaurant owner cannot be added as a staff member");
    }

    const user = await userRepo.getUser(targetUserId);
    if (!user || user.isDeleted || user.accountStatus !== "active") {
        throw new AppError(404, "User not found");
    }

    try {
        return await staffRepo.createStaffMember({
            restaurantId: restaurant._id,
            userId: targetUserId,
            role,
        });
    } catch (error) {
        if (error.code === 11000) {
            throw new AppError(409, "User is already a staff member of this restaurant");
        }
        throw error;
    }
};

exports.listStaffMembers = async restaurant => {
    return staffRepo.listStaffMembers(restaurant._id);
};

exports.updateStaffMember = async (restaurant, staffId, data) => {
    if (!mongoose.Types.ObjectId.isValid(staffId)) {
        throw new AppError(400, "Invalid staff member id");
    }

    const filteredData = Object.fromEntries(
        Object.entries(data).filter(([key]) => UPDATABLE_FIELDS.includes(key))
    );
    if (Object.keys(filteredData).length === 0) {
        throw new AppError(400, "No valid fields provided for update");
    }

    const staffMember = await staffRepo.updateStaffMember(
        { _id: staffId, restaurantId: restaurant._id },
        { $set: filteredData }
    );
    if (!staffMember) throw new AppError(404, "Staff member not found");

    return staffMember;
};

exports.removeStaffMember = async (restaurant, staffId) => {
    if (!mongoose.Types.ObjectId.isValid(staffId)) {
        throw new AppError(400, "Invalid staff member id");
    }

    const staffMember = await staffRepo.deleteStaffMember({
        _id: staffId,
        restaurantId: restaurant._id,
    });
    if (!staffMember) throw new AppError(404, "Staff member not found");

    return staffMember;
};
