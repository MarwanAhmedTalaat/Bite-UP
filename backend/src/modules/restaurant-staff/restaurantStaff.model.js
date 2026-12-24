const mongoose = require("mongoose");

const restaurantStaffSchema = new mongoose.Schema(
    {
        restaurantId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Restaurant",
            required: true,
        },
        userId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true,
        },
        role: {
            type: String,
            enum: ["manager", "cashier", "kitchen"],
            required: true,
        },
        isActive: {
            type: Boolean,
            default: true,
            required: true,
        },
    },
    {
        timestamps: true,
        versionKey: false,
        strict: "throw",
    }
);

restaurantStaffSchema.index(
    { restaurantId: 1, userId: 1 },
    { unique: true, name: "restaurant_staff_membership_unique" }
);

restaurantStaffSchema.index(
    { userId: 1, isActive: 1 },
    { name: "restaurant_staff_user_memberships" }
);

module.exports = mongoose.model("RestaurantStaff", restaurantStaffSchema);
