const catchAsync = require("../../core/utils/catchAsync");
const reviewService = require("./review.service");

exports.createReview = catchAsync(async (req, res) => {
    const review = await reviewService.createReview(
        req.params.restaurantId,
        req.user,
        req.body
    );

    return res.status(201).json({
        success: true,
        data: { review },
    });
});

exports.listMyReviews = catchAsync(async (req, res) => {
    const { reviews, pagination } = await reviewService.listMyReviews(
        req.params.restaurantId,
        req.user,
        req.query
    );

    return res.status(200).json({
        success: true,
        results: reviews.length,
        data: { reviews, pagination },
    });
});

exports.getMyReview = catchAsync(async (req, res) => {
    const review = await reviewService.getMyReview(
        req.params.restaurantId,
        req.user,
        req.params.reviewId
    );

    return res.status(200).json({
        success: true,
        data: { review },
    });
});

exports.updateMyReview = catchAsync(async (req, res) => {
    const review = await reviewService.updateMyReview(
        req.params.restaurantId,
        req.user,
        req.params.reviewId,
        req.body
    );

    return res.status(200).json({
        success: true,
        data: { review },
    });
});

exports.deleteMyReview = catchAsync(async (req, res) => {
    await reviewService.deleteMyReview(
        req.params.restaurantId,
        req.user,
        req.params.reviewId
    );

    return res.status(204).send();
});

exports.listRestaurantReviews = catchAsync(async (req, res) => {
    const { reviews, summary, pagination } =
        await reviewService.listRestaurantReviews(
            req.params.restaurantId,
            req.query
        );

    return res.status(200).json({
        success: true,
        results: reviews.length,
        data: { reviews, summary, pagination },
    });
});

exports.getRestaurantReviewSummary = catchAsync(async (req, res) => {
    const summary = await reviewService.getRestaurantReviewSummary(
        req.params.restaurantId
    );

    return res.status(200).json({
        success: true,
        data: { summary },
    });
});
