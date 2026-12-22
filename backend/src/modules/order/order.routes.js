const express = require("express");
const controller = require("./order.controller");
const validate = require("../../core/middleware/Validation");
const authMiddleware = require("../../core/middleware/auth.middleware");
const {
    requireRestaurantRole,
} = require("../restaurant-staff/restaurantStaff.middleware");
const { updateOrderStatusSchema } = require("./order.validation");

const router = express.Router({ mergeParams: true });
const customerRouter = express.Router();

customerRouter.get("/mine", authMiddleware.protect, controller.listMyOrders);
customerRouter.patch(
    "/mine/:orderId/cancel",
    authMiddleware.protect,
    controller.cancelMyOrder
);

router.post("/", authMiddleware.protect, controller.createOrder);
router.get("/mine", authMiddleware.protect, controller.listMyOrders);
router.get("/mine/:orderId", authMiddleware.protect, controller.getMyOrder);
router.patch(
    "/mine/:orderId/cancel",
    authMiddleware.protect,
    controller.cancelMyOrder
);

router.get(
    "/",
    authMiddleware.protect,
    requireRestaurantRole("manager", "cashier"),
    controller.listRestaurantOrders
);
router.get(
    "/:orderId",
    authMiddleware.protect,
    requireRestaurantRole("manager", "cashier"),
    controller.getRestaurantOrder
);
router.patch(
    "/:orderId/status",
    authMiddleware.protect,
    requireRestaurantRole("manager", "cashier"),
    validate(updateOrderStatusSchema),
    controller.updateOrderStatus
);

module.exports = router;
module.exports.customerRouter = customerRouter;
