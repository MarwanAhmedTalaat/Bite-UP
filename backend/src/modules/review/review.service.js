const mongoose = require("mongoose");

const reviewRepo = require("./review.repository");
const orderRepo = require("../order/order.repository");
const restaurantService = require("../restaurant/restaurant.service");
const AppError = require("../../core/utils/AppError");
const { reviewListQuerySchema } = require("./review.validation");

const assertObjectId = (id, label) => {
    if (!mongoose.Types.ObjectId.isValid(id)) {
        throw new AppError(400, `Invalid ${label} id`);
    }
};

const parseListQuery = query => {
    const parsed = reviewListQuerySchema.safeParse(query);
    if (!parsed.success) {
        throw new AppError(400, "Invalid review filters");
    }

    return parsed.data;
};

const normalizeComment = comment =>
    typeof comment === "string" && comment.trim() ? comment.trim() : null;

const formatSummary = row => {
    if (!row) return { averageRating: 0, reviewCount: 0 };

    return {
        averageRating: Math.round(row.averageRating * 100) / 100,
        reviewCount: row.reviewCount,
    };
};

const toReviewView = review => ({
    _id: review._id,
    restaurantId: review.restaurantId,
    customerId: review.customerId,
    orderId: review.orderId,
    rating: review.rating,
    comment: review.comment ?? null,
    createdAt: review.createdAt,
    updatedAt: review.updatedAt,
});

const listReviews = async (filter, query) => {
    const { page, limit } = parseListQuery(query);
    const [reviews, total] = await Promise.all([
        reviewRepo.listReviews(filter, { skip: (page - 1) * limit, limit }),
        reviewRepo.countReviews(filter),
    ]);

    return {
        reviews: reviews.map(toReviewView),
        pagination: { page, limit, total },
    };
};

exports.createReview = async (restaurantId, user, data) => {
    await restaurantService.getPublicRestaurant(restaurantId);
    assertObjectId(data.orderId, "order");

    const order = await orderRepo.getOrder({
        _id: data.orderId,
        restaurantId,
        customerId: user._id,
    });
    if (!order) throw new AppError(404, "Order not found");

    if (order.status !== "completed") {
        throw new AppError(409, "Order is not completed");
    }

    const existing = await reviewRepo.getReview({ orderId: data.orderId });
    if (existing) throw new AppError(409, "Review already exists");

    let review;
    try {
        review = await reviewRepo.createReview({
            restaurantId: order.restaurantId,
            customerId: user._id,
            orderId: data.orderId,
            rating: data.rating,
            comment: normalizeComment(data.comment),
        });
    } catch (error) {
        if (error.code === 11000) {
            throw new AppError(409, "Review already exists");
        }
        throw error;
    }

    return toReviewView(review);
};

exports.listMyReviews = async (restaurantId, user, query) => {
    return listReviews(
        { restaurantId, customerId: user._id },
        query
    );
};

exports.getMyReview = async (restaurantId, user, reviewId) => {
    assertObjectId(reviewId, "review");

    const review = await reviewRepo.getReview({
        _id: reviewId,
        restaurantId,
        customerId: user._id,
    });
    if (!review) throw new AppError(404, "Review not found");

    return toReviewView(review);
};

exports.updateMyReview = async (restaurantId, user, reviewId, data) => {
    assertObjectId(reviewId, "review");

    const changes = {};
    if (data.rating !== undefined) changes.rating = data.rating;
    if (data.comment !== undefined) {
        changes.comment = normalizeComment(data.comment);
    }

    const updated = await reviewRepo.updateReview(
        { _id: reviewId, restaurantId, customerId: user._id },
        { $set: changes }
    );
    if (!updated) throw new AppError(404, "Review not found");

    return toReviewView(updated);
};

exports.deleteMyReview = async (restaurantId, user, reviewId) => {
    assertObjectId(reviewId, "review");

    const deleted = await reviewRepo.deleteReview({
        _id: reviewId,
        restaurantId,
        customerId: user._id,
    });
    if (!deleted) throw new AppError(404, "Review not found");

    return toReviewView(deleted);
};

exports.listRestaurantReviews = async (restaurantId, query) => {
    await restaurantService.getPublicRestaurant(restaurantId);
    const { page, limit } = parseListQuery(query);

    const [reviews, total, summaryRow] = await Promise.all([
        reviewRepo.listReviews(
            { restaurantId },
            { skip: (page - 1) * limit, limit }
        ),
        reviewRepo.countReviews({ restaurantId }),
        reviewRepo.getRatingSummary(restaurantId),
    ]);

    return {
        reviews: reviews.map(toReviewView),
        summary: formatSummary(summaryRow),
        pagination: { page, limit, total },
    };
};

exports.getRestaurantReviewSummary = async restaurantId => {
    await restaurantService.getPublicRestaurant(restaurantId);

    const summaryRow = await reviewRepo.getRatingSummary(restaurantId);
    return formatSummary(summaryRow);
};
