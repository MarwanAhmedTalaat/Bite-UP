const express = require("express");
const controller = require("./adminDashboard.controller");
const validate = require("../../core/middleware/Validation");
const authMiddleware = require("../../core/middleware/auth.middleware");
const {
    adminRestaurantStatusSchema,
} = require("./adminDashboard.validation");

const router = express.Router();

router.get(
    "/overview",
    authMiddleware.protect,
    authMiddleware.restrictTo("admin"),
    controller.getOverview
);
router.get(
    "/restaurants",
    authMiddleware.protect,
    authMiddleware.restrictTo("admin"),
    controller.listRestaurants
);
router.patch(
    "/restaurants/:restaurantId/status",
    authMiddleware.protect,
    authMiddleware.restrictTo("admin"),
    validate(adminRestaurantStatusSchema),
    controller.updateRestaurantStatus
);
router.get(
    "/orders",
    authMiddleware.protect,
    authMiddleware.restrictTo("admin"),
    controller.listOrders
);

module.exports = router;
