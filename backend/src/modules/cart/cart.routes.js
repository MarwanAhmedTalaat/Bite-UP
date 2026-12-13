const express = require("express");
const controller = require("./cart.controller");
const validate = require("../../core/middleware/Validation");
const authMiddleware = require("../../core/middleware/auth.middleware");
const {
    createCartSchema,
    addCartItemSchema,
    updateCartItemSchema,
} = require("./cart.validation");

const router = express.Router({ mergeParams: true });

router.post("/", authMiddleware.protect, validate(createCartSchema), controller.createCart);
router.get("/", authMiddleware.protect, controller.getMyCart);
router.post("/items", authMiddleware.protect, validate(addCartItemSchema), controller.addItem);
router.patch(
    "/items/:itemId",
    authMiddleware.protect,
    validate(updateCartItemSchema),
    controller.updateItemQuantity
);
router.delete("/items/:itemId", authMiddleware.protect, controller.removeItem);

router.post("/share", authMiddleware.protect, controller.shareCart);
router.post("/checkout", authMiddleware.protect, controller.checkout);

router.get("/shared/:shareToken", authMiddleware.protect, controller.getSharedCart);
router.post("/shared/:shareToken/join", authMiddleware.protect, controller.joinSharedCart);
router.post(
    "/shared/:shareToken/items",
    authMiddleware.protect,
    validate(addCartItemSchema),
    controller.addSharedItem
);
router.patch(
    "/shared/:shareToken/items/:itemId",
    authMiddleware.protect,
    validate(updateCartItemSchema),
    controller.updateSharedItemQuantity
);
router.delete(
    "/shared/:shareToken/items/:itemId",
    authMiddleware.protect,
    controller.removeSharedItem
);

module.exports = router;
