const express = require("express");
const controller = require("./restaurantStaff.controller");
const validate = require("../../core/middleware/Validation");
const authMiddleware = require("../../core/middleware/auth.middleware");
const { requireRestaurantOwner } = require("./restaurantStaff.middleware");
const { addStaffSchema, updateStaffSchema } = require("./restaurantStaff.validation");


const router = express.Router({ mergeParams: true });

router.post(
    "/",
    authMiddleware.protect,
    requireRestaurantOwner,
    validate(addStaffSchema),
    controller.addStaffMember
);
router.get(
    "/",
    authMiddleware.protect,
    requireRestaurantOwner,
    controller.listStaffMembers
);
router.patch(
    "/:staffId",
    authMiddleware.protect,
    requireRestaurantOwner,
    validate(updateStaffSchema),
    controller.updateStaffMember
);
router.delete(
    "/:staffId",
    authMiddleware.protect,
    requireRestaurantOwner,
    controller.removeStaffMember
);

module.exports = router;
