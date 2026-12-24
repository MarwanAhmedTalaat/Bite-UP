const mongoose = require("mongoose");

const Review = require("./review.model");

exports.createReview = async (data, session = null) => {
    const options = session ? { session } : {};
    const [review] = await Review.create([data], options);
    return review;
};

exports.getReview = async filter => {
    return Review.findOne(filter).lean();
};

exports.listReviews = async (filter, { skip = 0, limit = 20 } = {}) => {
    return Review.find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean();
};

exports.countReviews = async filter => {
    return Review.countDocuments(filter);
};

exports.updateReview = async (filter, update, session = null) => {
    const options = {
        returnDocument: "after",
        runValidators: true,
        ...(session && { session }),
    };

    return Review.findOneAndUpdate(filter, update, options).lean();
};

exports.deleteReview = async filter => {
    return Review.findOneAndDelete(filter).lean();
};

exports.getRatingSummary = async restaurantId => {
    const pipeline = [
        {
            $match: {
                restaurantId: new mongoose.Types.ObjectId(restaurantId),
            },
        },
        {
            $group: {
                _id: "$restaurantId",
                averageRating: { $avg: "$rating" },
                reviewCount: { $sum: 1 },
            },
        },
        {
            $project: {
                _id: 0,
                averageRating: 1,
                reviewCount: 1,
            },
        },
    ];

    const results = await Review.aggregate(pipeline);
    return results[0] || null;
};

exports.getPlatformRatingSummary = async () => {
    const pipeline = [
        {
            $group: {
                _id: null,
                averageRating: { $avg: "$rating" },
                reviewCount: { $sum: 1 },
            },
        },
        {
            $project: {
                _id: 0,
                averageRating: 1,
                reviewCount: 1,
            },
        },
    ];

    const results = await Review.aggregate(pipeline);
    return results[0] || null;
};
