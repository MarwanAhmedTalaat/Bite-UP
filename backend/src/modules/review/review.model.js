const mongoose = require("mongoose");

const reviewSchema = new mongoose.Schema(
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
        orderId: {
            type: mongoose.Schema.Types.ObjectId,
            ref: "Order",
            required: true,
        },
        rating: {
            type: Number,
            required: true,
            min: 1,
            max: 5,
            validate: {
                validator: Number.isInteger,
                message: "Rating must be a whole number",
            },
        },
        comment: {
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

reviewSchema.index(
    { orderId: 1 },
    { unique: true, name: "review_order_unique" }
);
reviewSchema.index(
    { restaurantId: 1, createdAt: -1 },
    { name: "review_restaurant_feed" }
);
reviewSchema.index(
    { customerId: 1, createdAt: -1 },
    { name: "review_customer_history" }
);

module.exports = mongoose.model("Review", reviewSchema);
