const RestaurantStaff = require("./restaurantStaff.model");

exports.createStaffMember = async (data, session = null) => {
    const options = session ? { session } : {};
    const [staffMember] = await RestaurantStaff.create([data], options);
    return staffMember;
};

exports.getActiveStaffMember = async (restaurantId, userId) => {
    return RestaurantStaff.findOne({ restaurantId, userId, isActive: true }).lean();
};

exports.listStaffMembers = async (restaurantId) => {
    return RestaurantStaff.find({ restaurantId })
        .sort({ createdAt: 1 })
        .lean();
};

exports.updateStaffMember = async (filter, update, session = null) => {
    const options = {
        returnDocument: "after",
        runValidators: true,
        ...(session && { session }),
    };

    return RestaurantStaff.findOneAndUpdate(filter, update, options).lean();
};

exports.deleteStaffMember = async (filter) => {
    return RestaurantStaff.findOneAndDelete(filter).lean();
};
