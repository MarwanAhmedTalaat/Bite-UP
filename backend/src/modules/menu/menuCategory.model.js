const mongoose = require("mongoose");

const menuCategorySchema = new mongoose.Schema(
    {
        restaurantId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Restaurant",
            required: true,
        },
        name: {
            type: String,
            required: true,
            trim: true,
            minlength: 2,
            maxlength: 100,
        },
        description: {
            type: String,
            trim: true,
            maxlength: 500,
            default: null,
        },
        sortOrder: {
            type: Number,
            required: true,
            default: 0,
            min: 0,
            max: 1000,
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

menuCategorySchema.index(
    { restaurantId: 1, name: 1 },
    { unique: true, name: "menu_category_name_unique" }
);
menuCategorySchema.index(
    { restaurantId: 1, isActive: 1, sortOrder: 1, name: 1 },
    { name: "menu_category_public_listing" }
);

module.exports = mongoose.model("MenuCategory", menuCategorySchema);
