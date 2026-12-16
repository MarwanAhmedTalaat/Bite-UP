const express = require("express");
const controller = require("./restaurant.controller");
const validate = require("../../core/middleware/Validation");
const authMiddleware = require("../../core/middleware/auth.middleware");
const { documentUploadLimiter } = require("../../core/middleware/rateLimit");
const { requireRestaurantOwner, requireRestaurantRole } = require("../restaurant-staff/restaurantStaff.middleware");
const {
    updateRestaurantSchema,
    restaurantImageUploadSchema,
    availabilitySchema,
    suspendRestaurantSchema,
} = require("./restaurant.validation");

const router = express.Router();

router.get("/", controller.listPublicRestaurants);
router.get("/mine", authMiddleware.protect, controller.getMyRestaurants);
router.get("/:restaurantId", controller.getPublicRestaurant);

router.patch(
    "/:restaurantId",
    authMiddleware.protect,
    requireRestaurantOwner,
    validate(updateRestaurantSchema),
    controller.updateMyRestaurant
);
router.post(
    "/:restaurantId/images/presign",
    authMiddleware.protect,
    requireRestaurantOwner,
    documentUploadLimiter,
    validate(restaurantImageUploadSchema),
    controller.createImageUploadUrl
);
router.patch(
    "/:restaurantId/availability",
    authMiddleware.protect,
    requireRestaurantRole("manager"),
    validate(availabilitySchema),
    controller.setAvailability
);

router.post(
    "/admin/:restaurantId/suspend",
    authMiddleware.protect,
    authMiddleware.restrictTo("admin"),
    validate(suspendRestaurantSchema),
    controller.suspendRestaurant
);
router.post(
    "/admin/:restaurantId/reactivate",
    authMiddleware.protect,
    authMiddleware.restrictTo("admin"),
    controller.reactivateRestaurant
);

module.exports = router;
