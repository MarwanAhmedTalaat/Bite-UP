const express = require("express");
const controller = require("./ownerDashboard.controller");
const authMiddleware = require("../../core/middleware/auth.middleware");
const {
    requireRestaurantRole,
} = require("../restaurant-staff/restaurantStaff.middleware");

const router = express.Router({ mergeParams: true });

router.get(
    "/overview",
    authMiddleware.protect,
    requireRestaurantRole("manager"),
    controller.getOverview
);
router.get(
    "/orders",
    authMiddleware.protect,
    requireRestaurantRole("manager"),
    controller.listOrders
);
router.get(
    "/insights",
    authMiddleware.protect,
    requireRestaurantRole("manager"),
    controller.getInsights
);

module.exports = router;
