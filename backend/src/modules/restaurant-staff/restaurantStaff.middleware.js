const mongoose = require("mongoose");

const restaurantRepo = require("../restaurant/restaurant.repository");
const staffRepo = require("./restaurantStaff.repository");
const AppError = require("../../core/utils/AppError");
const catchAsync = require("../../core/utils/catchAsync");

const FORBIDDEN_MESSAGE = "You do not have permission to access this route";

const loadRestaurant = async restaurantId => {
    if (!mongoose.Types.ObjectId.isValid(restaurantId)) {
        throw new AppError(400, "Invalid restaurant id");
    }

    const restaurant = await restaurantRepo.getRestaurantById(restaurantId);
    if (!restaurant) throw new AppError(404, "Restaurant not found");
    return restaurant;
};

const isOwner = (restaurant, userId) =>
    restaurant.ownerId.toString() === userId.toString();

const forbidden = () => new AppError(403, FORBIDDEN_MESSAGE);

exports.requireRestaurantOwner = catchAsync(async (req, res, next) => {
    const restaurant = await loadRestaurant(req.params.restaurantId);

    if (!isOwner(restaurant, req.user._id)) return next(forbidden());

    req.restaurant = restaurant;
    next();
});


exports.requireRestaurantRole = (...roles) =>
    catchAsync(async (req, res, next) => {
        const restaurant = await loadRestaurant(req.params.restaurantId);

        if (isOwner(restaurant, req.user._id)) {
            req.restaurant = restaurant;
            return next();
        }

        const staffMember = await staffRepo.getActiveStaffMember(
            restaurant._id,
            req.user._id
        );

        if (!staffMember || !staffMember.isActive || !roles.includes(staffMember.role)) {
            return next(forbidden());
        }

        req.restaurant = restaurant;
        req.staffMember = staffMember;
        next();
    });
