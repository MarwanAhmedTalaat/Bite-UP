const mongoose = require("mongoose");
const {
    notificationTypes,
    notificationRefTypes,
} = require("./notification.validation");

const notificationSchema = new mongoose.Schema(
    {
        recipientUserId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true,
        },
        type: {
            type: String,
            enum: notificationTypes,
            required: true,
        },
        title: {
            type: String,
            trim: true,
            maxlength: 120,
            required: true,
        },
        message: {
            type: String,
            trim: true,
            maxlength: 500,
            required: true,
        },
        refType: {
            type: String,
            enum: notificationRefTypes,
            default: null,
        },
        refId: {
            type: mongoose.Schema.Types.ObjectId,
            default: null,
        },
        isRead: {
            type: Boolean,
            default: false,
            required: true,
        },
        readAt: {
            type: Date,
            default: null,
        },
        expiresAt: {
            type: Date,
            default: null,
        },
    },
    {
        timestamps: true,
        versionKey: false,
        strict: "throw",
    }
);

notificationSchema.index(
    { recipientUserId: 1, isRead: 1, createdAt: -1 },
    { name: "notification_inbox" }
);
notificationSchema.index(
    { expiresAt: 1 },
    { expireAfterSeconds: 0, name: "notification_ttl" }
);

module.exports = mongoose.model("Notification", notificationSchema);
