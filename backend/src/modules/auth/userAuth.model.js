
const mongoose = require("mongoose");

const userAuthSchema = new mongoose.Schema(
    {
        userId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true,
            unique: true,
        },

        email: {
            type: String,
            required: true,
            unique: true,
            trim: true,
            lowercase: true,
        },

        phone: {
            type: String,
            trim: true,
        },

        passwordHash: {
            type: String,
            select: false,
        },

        googleId: {
            type: String,
        },

        resetOtpHash: {
            type: String,
            select: false,
        },

        resetOtpExpiresAt: {
            type: Date,
            select: false,
        },

        resetOtpAttempts: {
            type: Number,
            default: 0,
            select: false,
        },

        resetOtpVerifiedAt: {
            type: Date,
            select: false,
        },

        activationTokenHash: {
            type: String,
            select: false,
        },

        activationTokenExpiresAt: {
            type: Date,
            select: false,
        },
    },
    {
        timestamps: true,
        versionKey: false,
    }
);

userAuthSchema.index(
    { phone: 1 },
    {
        unique: true,
        partialFilterExpression: {
            phone: { $type: "string" },
        },
    }
);

userAuthSchema.index(
    { googleId: 1 },
    {
        unique: true,
        partialFilterExpression: {
            googleId: { $type: "string" },
        },
    }
);

userAuthSchema.index(
    { activationTokenHash: 1 },
    {
        unique: true,
        sparse: true,
    }
);

const UserAuth = mongoose.model("UserAuth", userAuthSchema);

module.exports = UserAuth;
