const express = require("express");
const controller = require("./review.controller");
const validate = require("../../core/middleware/Validation");
const authMiddleware = require("../../core/middleware/auth.middleware");
const {
    createReviewSchema,
    updateReviewSchema,
} = require("./review.validation");

const router = express.Router({ mergeParams: true });

router.get("/", controller.listRestaurantReviews);
router.get("/summary", controller.getRestaurantReviewSummary);

router.get("/mine", authMiddleware.protect, controller.listMyReviews);
router.post(
    "/",
    authMiddleware.protect,
    validate(createReviewSchema),
    controller.createReview
);
router.get(
    "/mine/:reviewId",
    authMiddleware.protect,
    controller.getMyReview
);
router.patch(
    "/mine/:reviewId",
    authMiddleware.protect,
    validate(updateReviewSchema),
    controller.updateMyReview
);
router.delete(
    "/mine/:reviewId",
    authMiddleware.protect,
    controller.deleteMyReview
);

module.exports = router;
