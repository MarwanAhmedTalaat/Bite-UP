const mongoose = require("mongoose");

const addressSchema = new mongoose.Schema(
    {
        city: {
            type: String,
            required: true,
            enum: ["New Nubaria City"],
        },
        district: {
            type: String,
            required: true,
            trim: true,
            maxlength: 100,
        },
        street: {
            type: String,
            required: true,
            trim: true,
            maxlength: 150,
        },
        building: {
            type: String,
            trim: true,
            maxlength: 50,
        },
        landmark: {
            type: String,
            trim: true,
            maxlength: 150,
        },
        latitude: {
            type: Number,
            min: -90,
            max: 90,
        },
        longitude: {
            type: Number,
            min: -180,
            max: 180,
        },
    },
    { _id: false, strict: "throw" }
);

const restaurantSchema = new mongoose.Schema(
    {
        applicationId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "RestaurantApplication",
            required: true,
            unique: true,
        },
        ownerId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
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
            required: true,
            trim: true,
            maxlength: 1000,
        },
        logoUrl: {
            type: String,
            trim: true,
            maxlength: 2048,
            default: null,
        },
        coverImageUrl: {
            type: String,
            trim: true,
            maxlength: 2048,
            default: null,
        },
        contactPhone: {
            type: String,
            required: true,
            trim: true,
            maxlength: 20,
        },
        address: {
            type: addressSchema,
            required: true,
        },
        adminStatus: {
            type: String,
            enum: ["active", "suspended"],
            default: "active",
            required: true,
        },
        isOpen: {
            type: Boolean,
            default: false,
            required: true,
        },
        isPublic: {
            type: Boolean,
            default: false,
            required: true,
        },
        suspendedAt: {
            type: Date,
            default: null,
        },
        suspendedBy: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            default: null,
        },
        suspensionReason: {
            type: String,
            trim: true,
            maxlength: 500,
            default: null,
        },
    },
    {
        timestamps: true,
        versionKey: false,
        strict: "throw",
    }
);

restaurantSchema.index(
    { adminStatus: 1, isPublic: 1, name: 1 },
    { name: "restaurant_public_listing" }
);
restaurantSchema.index(
    { ownerId: 1, adminStatus: 1 },
    { name: "restaurant_owner_dashboard" }
);

module.exports = mongoose.model("Restaurant", restaurantSchema);
