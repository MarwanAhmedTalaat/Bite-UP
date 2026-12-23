const mongoose = require("mongoose");

const restaurantRepo = require("./restaurant.repository");
const publicStorage = require("../../core/storage/publicStorage");
const AppError = require("../../core/utils/AppError");
const { publicRestaurantListQuerySchema } = require("./restaurant.validation");

const OWNER_UPDATABLE_FIELDS = [
    "name",
    "description",
    "contactPhone",
    "address",
    "logoUrl",
    "coverImageUrl",
];

const assertObjectId = id => {
    if (!mongoose.Types.ObjectId.isValid(id)) {
        throw new AppError(400, "Invalid restaurant id");
    }
};

const toPublicView = restaurant => ({
    _id: restaurant._id,
    name: restaurant.name,
    description: restaurant.description,
    contactPhone: restaurant.contactPhone,
    address: restaurant.address,
    logoUrl: restaurant.logoUrl ?? null,
    coverImageUrl: restaurant.coverImageUrl ?? null,
    isOpen: restaurant.isOpen,
});

const toOwnerView = restaurant => ({
    _id: restaurant._id,
    name: restaurant.name,
    description: restaurant.description,
    contactPhone: restaurant.contactPhone,
    address: restaurant.address,
    logoUrl: restaurant.logoUrl ?? null,
    coverImageUrl: restaurant.coverImageUrl ?? null,
    adminStatus: restaurant.adminStatus,
    isOpen: restaurant.isOpen,
    isPublic: restaurant.isPublic,
    suspendedAt: restaurant.suspendedAt,
    suspensionReason: restaurant.suspensionReason,
    createdAt: restaurant.createdAt,
    updatedAt: restaurant.updatedAt,
});

const resolveFailedUpdate = async (restaurantId, message) => {
    const restaurant = await restaurantRepo.getRestaurantById(restaurantId);

    if (!restaurant) throw new AppError(404, "Restaurant not found");
    throw new AppError(409, message);
};

exports.listPublicRestaurants = async query => {
    const parsedQuery = publicRestaurantListQuerySchema.safeParse(query);
    if (!parsedQuery.success) {
        throw new AppError(400, "Invalid restaurant list filters");
    }
    const { page, limit, isOpen } = parsedQuery.data;

    const [restaurants, total] = await Promise.all([
        restaurantRepo.listPublicRestaurants({
            isOpen,
            skip: (page - 1) * limit,
            limit,
        }),
        restaurantRepo.countPublicRestaurants({ isOpen }),
    ]);

    return {
        restaurants: restaurants.map(toPublicView),
        pagination: { page, limit, total },
    };
};

exports.getPublicRestaurant = async restaurantId => {
    assertObjectId(restaurantId);

    const restaurant = await restaurantRepo.getPublicRestaurantById(restaurantId);
    if (!restaurant) throw new AppError(404, "Restaurant not found");

    return toPublicView(restaurant);
};

exports.getMyRestaurants = async ownerId => {
    const restaurants = await restaurantRepo.getRestaurantsByOwner(ownerId);

    return restaurants.map(toOwnerView);
};

exports.updateMyRestaurant = async (restaurantId, ownerId, data) => {
    assertObjectId(restaurantId);

    const filteredData = Object.fromEntries(
        Object.entries(data).filter(([key]) => OWNER_UPDATABLE_FIELDS.includes(key))
    );
    if (Object.keys(filteredData).length === 0) {
        throw new AppError(400, "No valid fields provided for update");
    }

    const existing = filteredData.logoUrl !== undefined ||
        filteredData.coverImageUrl !== undefined
        ? await restaurantRepo.getRestaurantById(restaurantId)
        : null;
    const restaurant = await restaurantRepo.updateRestaurant(
        { _id: restaurantId, ownerId },
        { $set: filteredData }
    );
    if (!restaurant) throw new AppError(404, "Restaurant not found");

    if (existing) {
        const replacedUrls = [];
        if (
            filteredData.logoUrl !== undefined &&
            existing.logoUrl &&
            existing.logoUrl !== restaurant.logoUrl
        ) {
            replacedUrls.push(existing.logoUrl);
        }
        if (
            filteredData.coverImageUrl !== undefined &&
            existing.coverImageUrl &&
            existing.coverImageUrl !== restaurant.coverImageUrl
        ) {
            replacedUrls.push(existing.coverImageUrl);
        }
        await publicStorage.removePublicImages(replacedUrls);
    }

    return toOwnerView(restaurant);
};

exports.createImageUploadUrl = async (restaurant, data) => {
    const key = publicStorage.buildPublicImageKey({
        prefix: `restaurants/${restaurant._id}/${data.kind}`,
        contentType: data.contentType,
    });
    return publicStorage.createImageUploadUrl({
        key,
        contentType: data.contentType,
        sizeBytes: data.sizeBytes,
    });
};

exports.setAvailability = async (restaurantId, isOpen) => {
    assertObjectId(restaurantId);

    const restaurant = await restaurantRepo.updateRestaurant(
        isOpen ? { _id: restaurantId, adminStatus: "active" } : { _id: restaurantId },
        { $set: { isOpen } }
    );

    if (!restaurant) {
        await resolveFailedUpdate(restaurantId, "Suspended restaurants cannot be opened");
    }

    return toOwnerView(restaurant);
};

exports.suspendRestaurant = async (restaurantId, adminId, reason = null) => {
    assertObjectId(restaurantId);

    const restaurant = await restaurantRepo.updateRestaurant(
        { _id: restaurantId, adminStatus: "active" },
        {
            $set: {
                adminStatus: "suspended",
                isOpen: false,
                suspendedAt: new Date(),
                suspendedBy: adminId,
                suspensionReason: reason ? reason.trim() : null,
            },
        }
    );

    if (!restaurant) {
        await resolveFailedUpdate(restaurantId, "Restaurant is already suspended");
    }

    return restaurant;
};

exports.reactivateRestaurant = async restaurantId => {
    assertObjectId(restaurantId);

    const restaurant = await restaurantRepo.updateRestaurant(
        { _id: restaurantId, adminStatus: "suspended" },
        {
            $set: { adminStatus: "active", isOpen: false },
            $unset: { suspendedAt: 1, suspendedBy: 1, suspensionReason: 1 },
        }
    );

    if (!restaurant) {
        await resolveFailedUpdate(restaurantId, "Restaurant is not suspended");
    }

    return restaurant;
}
