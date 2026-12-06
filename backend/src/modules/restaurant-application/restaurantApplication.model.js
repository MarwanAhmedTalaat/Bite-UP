const mongoose = require("mongoose");

const applicantSchema = new mongoose.Schema(
    {
        firstName: {
            type: String,
            required: true,
            trim: true,
            minlength: 3,
            maxlength: 20,
        },
        lastName: {
            type: String,
            required: true,
            trim: true,
            minlength: 3,
            maxlength: 40,
        },
        email: {
            type: String,
            required: true,
            trim: true,
            lowercase: true,
        },
        phone: {
            type: String,
            required: true,
            trim: true,
            maxlength: 20,
        },
    },
    { _id: false, strict: "throw" }
);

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
        latitude: { type: Number, min: -90, max: 90 },
        longitude: { type: Number, min: -180, max: 180 },
    },
    { _id: false, strict: "throw" }
);

const restaurantDetailsSchema = new mongoose.Schema(
    {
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
    },
    { _id: false, strict: "throw" }
);

const documentSchema = new mongoose.Schema(
    {
        kind: {
            type: String,
            enum: [
                "business_document",
                "owner_identity_document",
                "restaurant_photo",
            ],
            required: true,
        },
        objectKey: {
            type: String,
            required: true,
            select: false,
        },
        originalName: {
            type: String,
            required: true,
            trim: true,
            maxlength: 150,
        },
        contentType: {
            type: String,
            enum: ["application/pdf", "image/jpeg", "image/png"],
            required: true,
        },
        sizeBytes: {
            type: Number,
            required: true,
            min: 1,
            max: 10 * 1024 * 1024,
        },
        status: {
            type: String,
            enum: ["pending_upload", "uploaded"],
            default: "pending_upload",
            required: true,
        },
        uploadedAt: {
            type: Date,
            default: null,
        },
    },
    { timestamps: false, strict: "throw" }
);

const restaurantApplicationSchema = new mongoose.Schema(
    {
        applicantUserId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            default: null,
        },
        applicant: {
            type: applicantSchema,
            required: true,
        },
        restaurant: {
            type: restaurantDetailsSchema,
            required: true,
        },
        documents: {
            type: [documentSchema],
            default: [],
            validate: {
                validator: documents => documents.length <= 8,
                message: "An application can include at most 8 documents",
            },
        },
        status: {
            type: String,
            enum: ["draft", "pending", "deleting", "approved", "rejected"],
            default: "draft",
            required: true,
        },
        openApplicantEmail: {
            type: String,
            trim: true,
            lowercase: true,
            select: false,
        },
        draftTokenHash: {
            type: String,
            select: false,
        },
        draftExpiresAt: {
            type: Date,
            default: null,
            select: false,
        },
        submittedAt: {
            type: Date,
            default: null,
        },
        reviewedBy: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            default: null,
        },
        reviewedAt: {
            type: Date,
            default: null,
        },
        rejectionReason: {
            type: String,
            trim: true,
            maxlength: 500,
            default: null,
        },
        restaurantId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Restaurant",
            default: undefined,
        },
    },
    {
        timestamps: true,
        versionKey: false,
        strict: "throw",
    }
);

restaurantApplicationSchema.index(
    { status: 1, submittedAt: -1 },
    { name: "application_review_queue" }
);
restaurantApplicationSchema.index(
    { applicantUserId: 1, createdAt: -1 },
    { name: "application_applicant_history" }
);
restaurantApplicationSchema.index(
    { openApplicantEmail: 1 },
    {
        unique: true,
        sparse: true,
        name: "application_open_email_unique",
    }
);
restaurantApplicationSchema.index(
    { restaurantId: 1 },
    {
        unique: true,
        sparse: true,
        name: "application_restaurant_unique",
    }
);

module.exports = mongoose.model(
    "RestaurantApplication",
    restaurantApplicationSchema
);
