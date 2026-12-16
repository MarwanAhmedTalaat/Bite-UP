const express = require("express");
const controller = require("./menu.controller");
const validate = require("../../core/middleware/Validation");
const authMiddleware = require("../../core/middleware/auth.middleware");
const { documentUploadLimiter } = require("../../core/middleware/rateLimit");
const { requireRestaurantRole } = require("../restaurant-staff/restaurantStaff.middleware");
const {
    createCategorySchema,
    updateCategorySchema,
    createItemSchema,
    updateItemSchema,
    menuItemImageUploadSchema,
    itemAvailabilitySchema,
} = require("./menu.validation");

const router = express.Router({ mergeParams: true });

router.get("/categories", controller.listPublicCategories);
router.get("/items", controller.listPublicItems);
router.get("/items/:itemId", controller.getPublicItem);
router.get("/smart-suggestions", controller.getSmartSuggestions);

router.post(
    "/management/categories",
    authMiddleware.protect,
    requireRestaurantRole("manager"),
    validate(createCategorySchema),
    controller.createCategory
)
router.get(
    "/management/categories",
    authMiddleware.protect,
    requireRestaurantRole("manager"),
    controller.listCategoriesForManagement
)
router.patch(
    "/management/categories/:categoryId",
    authMiddleware.protect,
    requireRestaurantRole("manager"),
    validate(updateCategorySchema),
    controller.updateCategory
)
router.delete(
    "/management/categories/:categoryId",
    authMiddleware.protect,
    requireRestaurantRole("manager"),
    controller.deleteCategory
)

router.post(
    "/management/items/images/presign",
    authMiddleware.protect,
    requireRestaurantRole("manager"),
    documentUploadLimiter,
    validate(menuItemImageUploadSchema),
    controller.createItemImageUploadUrl
);
router.post(
    "/management/items",
    authMiddleware.protect,
    requireRestaurantRole("manager"),
    validate(createItemSchema),
    controller.createItem
);
router.get(
    "/management/items",
    authMiddleware.protect,
    requireRestaurantRole("manager"),
    controller.listItemsForManagement
);
router.patch(
    "/management/items/:itemId",
    authMiddleware.protect,
    requireRestaurantRole("manager"),
    validate(updateItemSchema),
    controller.updateItem
);
router.patch(
    "/management/items/:itemId/availability",
    authMiddleware.protect,
    requireRestaurantRole("manager"),
    validate(itemAvailabilitySchema),
    controller.setItemAvailability
);
router.delete(
    "/management/items/:itemId",
    authMiddleware.protect,
    requireRestaurantRole("manager"),
    controller.deleteItem
);

module.exports = router;
