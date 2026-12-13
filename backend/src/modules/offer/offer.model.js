const mongoose = require("mongoose");

const offerSchema = new mongoose.Schema(
    {
        restaurantId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Restaurant",
            required: true,
        },
        title: {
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
        targetType: {
            type: String,
            enum: ["item", "category", "restaurant"],
            required: true,
        },
        itemId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "MenuItem",
            default: null,
            validate: {
                validator: function (value) {
                    if (!(this instanceof mongoose.Document)) return true;
                    if (this.targetType === "item") return Boolean(value);
                    return value == null;
                },
                message: "itemId is required for item offers and forbidden otherwise",
            },
        },
        categoryId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "MenuCategory",
            default: null,
            validate: {
                validator: function (value) {
                    if (!(this instanceof mongoose.Document)) return true;
                    if (this.targetType === "category") return Boolean(value);
                    return value == null;
                },
                message: "categoryId is required for category offers and forbidden otherwise",
            },
        },
        discountType: {
            type: String,
            enum: ["percentage", "fixed"],
            required: true,
        },
        discountValue: {
            type: Number,
            required: true,
            min: 0.01,
            max: 100000,
            validate: {
                validator: function (value) {
                    if (!(this instanceof mongoose.Document)) return true;
                    if (this.discountType === "percentage") return value <= 100;
                    return true;
                },
                message: "Percentage discount cannot exceed 100",
            },
        },
        startsAt: {
            type: Date,
            default: null,
        },
        endsAt: {
            type: Date,
            default: null,
            validate: {
                validator: function (value) {
                    if (!(this instanceof mongoose.Document)) return true;
                    if (!value || !this.startsAt) return true;
                    return value > this.startsAt;
                },
                message: "Offer end date must be after start date",
            },
        },
        priority: {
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

offerSchema.index(
    { restaurantId: 1, isActive: 1, targetType: 1, startsAt: 1, endsAt: 1 },
    { name: "offer_active_lookup" }
);
offerSchema.index(
    { restaurantId: 1, createdAt: -1 },
    { name: "offer_management_listing" }
);

module.exports = mongoose.model("Offer", offerSchema);
