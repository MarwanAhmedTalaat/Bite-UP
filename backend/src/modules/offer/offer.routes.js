const express = require("express");
const controller = require("./offer.controller");
const validate = require("../../core/middleware/Validation");
const authMiddleware = require("../../core/middleware/auth.middleware");
const { requireRestaurantRole } = require("../restaurant-staff/restaurantStaff.middleware");
const {
    createOfferSchema,
    updateOfferSchema,
    offerStatusSchema,
} = require("./offer.validation");

const router = express.Router({ mergeParams: true });

router.get("/public", controller.listPublicOffers);

router.post(
    "/",
    authMiddleware.protect,
    requireRestaurantRole("manager"),
    validate(createOfferSchema),
    controller.createOffer
);
router.get(
    "/",
    authMiddleware.protect,
    requireRestaurantRole("manager"),
    controller.listOffersForManagement
);
router.patch(
    "/:offerId",
    authMiddleware.protect,
    requireRestaurantRole("manager"),
    validate(updateOfferSchema),
    controller.updateOffer
);
router.patch(
    "/:offerId/status",
    authMiddleware.protect,
    requireRestaurantRole("manager"),
    validate(offerStatusSchema),
    controller.setOfferStatus
);
router.delete(
    "/:offerId",
    authMiddleware.protect,
    requireRestaurantRole("manager"),
    controller.deleteOffer
);

module.exports = router;
