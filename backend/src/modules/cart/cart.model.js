const mongoose = require("mongoose");

const participantSchema = new mongoose.Schema(
    {
        userId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true,
        },
        joinedAt: {
            type: Date,
            default: Date.now,
            required: true,
        },
    },
    { _id: false, strict: "throw" }
);

const cartItemSchema = new mongoose.Schema(
    {
        itemId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "MenuItem",
            required: true,
        },
        participantId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true,
        },
        name: {
            type: String,
            required: true,
            trim: true,
            maxlength: 100,
        },
        quantity: {
            type: Number,
            required: true,
            min: 1,
            max: 99,
            validate: {
                validator: Number.isInteger,
                message: "Quantity must be a whole number",
            },
        },
        unitOriginalPriceCents: {
            type: Number,
            required: true,
            min: 0,
        },
        unitDiscountCents: {
            type: Number,
            default: 0,
            min: 0,
        },
        unitFinalPriceCents: {
            type: Number,
            required: true,
            min: 0,
        },
        offerId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Offer",
            default: null,
        },
        offerTitle: {
            type: String,
            trim: true,
            maxlength: 100,
            default: null,
        },
        addedAt: {
            type: Date,
            default: Date.now,
            required: true,
        },
    },
    { _id: false, strict: "throw" }
);

const cartSchema = new mongoose.Schema(
    {
        restaurantId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Restaurant",
            required: true,
        },
        ownerId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true,
        },
        status: {
            type: String,
            enum: ["active", "locked", "checked_out", "abandoned"],
            default: "active",
            required: true,
        },
        isGroup: {
            type: Boolean,
            default: false,
            required: true,
        },
        shareToken: {
            type: String,
            trim: true,
            default: null,
        },
        participants: {
            type: [participantSchema],
            validate: {
                validator: function (participants) {
                    if (!(this instanceof mongoose.Document)) return true;
                    const values = participants || [];
                    const userIds = values.map(participant => participant.userId.toString());
                    return (
                        values.length > 0 &&
                        new Set(userIds).size === userIds.length
                    );
                },
                message:
                    "Cart participants must be unique and cannot be empty",
            },
        },
        items: {
            type: [cartItemSchema],
            validate: {
                validator: function (items) {
                    if (!(this instanceof mongoose.Document)) return true;
                    const values = items || [];
                    const lineKeys = values.map(
                        item => `${item.participantId.toString()}:${item.itemId.toString()}`
                    );
                    return new Set(lineKeys).size === lineKeys.length;
                },
                message:
                    "A participant can have only one line per menu item",
            },
        },
        lockedAt: {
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

cartSchema.index(
    { restaurantId: 1, ownerId: 1 },
    {
        unique: true,
        partialFilterExpression: { status: "active" },
        name: "cart_active_owner_unique",
    }
);
cartSchema.index(
    { shareToken: 1 },
    {
        unique: true,
        partialFilterExpression: { shareToken: { $type: "string" } },
        name: "cart_share_token_unique",
    }
);
cartSchema.index(
    { "participants.userId": 1, status: 1 },
    { name: "cart_participant_lookup" }
);

module.exports = mongoose.model("Cart", cartSchema);
