const mongoose = require("mongoose");

const comboComponentSchema = new mongoose.Schema(
    {
        itemId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "MenuItem",
            required: true,
        },
        quantity: {
            type: Number,
            required: true,
            min: 1,
            max: 10,
        },
    },
    { _id: false, strict: "throw" }
);

const menuItemSchema = new mongoose.Schema(
    {
        restaurantId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Restaurant",
            required: true,
        },
        categoryId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "MenuCategory",
            required: true,
        },
        type: {
            type: String,
            enum: ["regular", "combo"],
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
            maxlength: 1000,
            default: null,
        },
        imageUrl: {
            type: String,
            trim: true,
            maxlength: 2048,
            default: null,
        },
        price: {
            type: Number,
            required: true,
            min: 0.01,
            max: 100000,
        },
        isAvailable: {
            type: Boolean,
            default: true,
            required: true,
        },
        prepTimeMinutes: {
            type: Number,
            min: 1,
            max: 240,
            default: null,
        },
        comboComponents: {
            type: [comboComponentSchema],
            validate: {
                validator: function (components) {
                    const values = components || [];
                    const itemIds = values.map(component => component.itemId.toString());
                    const referencesAreUnique =
                        new Set(itemIds).size === itemIds.length;
                    const isCombo = this instanceof mongoose.Document
                        ? this.type === "combo"
                        : values.length > 0;

                    if (!isCombo) return values.length === 0;
                    return values.length >= 2 && values.length <= 20 && referencesAreUnique;
                },
                message:
                    "Combo items require between 2 and 20 unique components; regular items cannot have components",
            },
        },
    },
    {
        timestamps: true,
        versionKey: false,
        strict: "throw",
    }
);

menuItemSchema.index(
    { restaurantId: 1, categoryId: 1, isAvailable: 1, name: 1 },
    { name: "menu_item_public_listing" }
);
menuItemSchema.index(
    { restaurantId: 1, "comboComponents.itemId": 1 },
    { name: "menu_item_combo_component_lookup" }
);

module.exports = mongoose.model("MenuItem", menuItemSchema);
