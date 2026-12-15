const mongoose = require("mongoose");

const nonNegativeInteger = {
    type: Number,
    required: true,
    min: 0,
    validate: {
        validator: Number.isInteger,
        message: "Value must be a whole number",
    },
};

const orderItemSchema = new mongoose.Schema(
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
            ...nonNegativeInteger,
            min: 1,
            max: 99,
        },
        unitOriginalPriceCents: nonNegativeInteger,
        unitDiscountCents: nonNegativeInteger,
        unitFinalPriceCents: nonNegativeInteger,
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
    },
    { _id: false, strict: "throw" }
);

const orderParticipantSchema = new mongoose.Schema(
    {
        userId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true,
        },
        itemCount: nonNegativeInteger,
        quantity: nonNegativeInteger,
        subtotalCents: nonNegativeInteger,
        discountCents: nonNegativeInteger,
        totalCents: nonNegativeInteger,
    },
    { _id: false, strict: "throw" }
);

const orderTotalsSchema = new mongoose.Schema(
    {
        itemCount: nonNegativeInteger,
        quantity: nonNegativeInteger,
        subtotalCents: nonNegativeInteger,
        discountCents: nonNegativeInteger,
        totalCents: nonNegativeInteger,
    },
    { _id: false, strict: "throw" }
);

const orderSchema = new mongoose.Schema(
    {
        restaurantId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Restaurant",
            required: true,
        },
        customerId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "User",
            required: true,
        },
        cartId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Cart",
            required: true,
        },
        status: {
            type: String,
            enum: [
                "pending",
                "accepted",
                "preparing",
                "ready",
                "completed",
                "cancelled",
                "rejected",
            ],
            default: "pending",
            required: true,
        },
        isGroup: {
            type: Boolean,
            default: false,
            required: true,
        },
        items: {
            type: [orderItemSchema],
            validate: {
                validator: items => Array.isArray(items) && items.length > 0,
                message: "Order must have at least one item",
            },
        },
        participants: {
            type: [orderParticipantSchema],
            validate: {
                validator: participants =>
                    Array.isArray(participants) && participants.length > 0,
                message: "Order must have at least one participant",
            },
        },
        totals: {
            type: orderTotalsSchema,
            required: true,
        },
        statusUpdatedAt: {
            type: Date,
            default: Date.now,
            required: true,
        },
    },
    {
        timestamps: true,
        versionKey: false,
        strict: "throw",
    }
);

orderSchema.index(
    { customerId: 1, createdAt: -1 },
    { name: "order_customer_history" }
);
orderSchema.index(
    { restaurantId: 1, status: 1, createdAt: -1 },
    { name: "order_restaurant_queue" }
);
orderSchema.index(
    { restaurantId: 1, createdAt: -1 },
    { name: "order_restaurant_history" }
);
orderSchema.index({ cartId: 1 }, { unique: true, name: "order_cart_unique" });

module.exports = mongoose.model("Order", orderSchema);
