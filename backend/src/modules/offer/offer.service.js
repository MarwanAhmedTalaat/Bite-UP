const mongoose = require("mongoose");

const offerRepo = require("./offer.repository");
const itemRepo = require("../menu/menuItem.repository");
const categoryRepo = require("../menu/menuCategory.repository");
const restaurantService = require("../restaurant/restaurant.service");
const AppError = require("../../core/utils/AppError");
const { managedOfferListQuerySchema } = require("./offer.validation");

const UPDATABLE_FIELDS = [
    "title",
    "description",
    "discountType",
    "discountValue",
    "startsAt",
    "endsAt",
    "priority",
    "isActive",
];

const SPECIFICITY_RANK = {
    item: 3,
    category: 2,
    restaurant: 1,
};

const toCents = amount => Math.round(amount * 100);

const fromCents = cents => cents / 100;

const assertObjectId = (id, label) => {
    if (!mongoose.Types.ObjectId.isValid(id)) {
        throw new AppError(400, `Invalid ${label} id`);
    }
};

const assertOfferInvariants = ({ discountType, discountValue, startsAt, endsAt }) => {
    if (discountType === "percentage" && discountValue > 100) {
        throw new AppError(400, "Percentage discount cannot exceed 100");
    }

    if (startsAt && endsAt && new Date(endsAt) <= new Date(startsAt)) {
        throw new AppError(400, "Offer end date must be after start date");
    }
};

const resolveTarget = async (restaurantId, data) => {
    if (data.targetType === "item") {
        assertObjectId(data.itemId, "menu item");
        const item = await itemRepo.getItemForRestaurant(restaurantId, data.itemId);
        if (!item) throw new AppError(404, "Menu item not found");
        return { itemId: data.itemId, categoryId: null };
    }

    if (data.targetType === "category") {
        assertObjectId(data.categoryId, "category");
        const category = await categoryRepo.getCategoryForRestaurant(
            restaurantId,
            data.categoryId
        );
        if (!category) throw new AppError(404, "Category not found");
        return { itemId: null, categoryId: data.categoryId };
    }

    return { itemId: null, categoryId: null };
};

const toPublicView = offer => ({
    _id: offer._id,
    title: offer.title,
    description: offer.description,
    targetType: offer.targetType,
    itemId: offer.itemId,
    categoryId: offer.categoryId,
    discountType: offer.discountType,
    discountValue: offer.discountValue,
    startsAt: offer.startsAt,
    endsAt: offer.endsAt,
    priority: offer.priority,
});

const toManagementView = offer => ({
    ...toPublicView(offer),
    isActive: offer.isActive,
    createdAt: offer.createdAt,
    updatedAt: offer.updatedAt,
});

const isOfferActiveAt = (offer, now) => {
    if (!offer.isActive) return false;
    if (offer.startsAt && new Date(offer.startsAt) > now) return false;
    if (offer.endsAt && new Date(offer.endsAt) <= now) return false;
    return true;
};

const matchesTarget = (offer, { itemId, categoryId }) => {
    if (offer.targetType === "item") {
        return offer.itemId && itemId && offer.itemId.toString() === itemId.toString();
    }
    if (offer.targetType === "category") {
        return (
            offer.categoryId &&
            categoryId &&
            offer.categoryId.toString() === categoryId.toString()
        );
    }
    return offer.targetType === "restaurant";
};

const calculateDiscountCents = (offer, originalPriceCents) => {
    if (offer.discountType === "percentage") {
        const rawDiscount = Math.round((originalPriceCents * offer.discountValue) / 100);
        return Math.min(originalPriceCents, rawDiscount);
    }
    return Math.min(originalPriceCents, toCents(offer.discountValue));
};

const compareCandidates = (a, b) => {
    const specificityDiff =
        SPECIFICITY_RANK[b.offer.targetType] - SPECIFICITY_RANK[a.offer.targetType];
    if (specificityDiff !== 0) return specificityDiff;

    const priorityDiff = (b.offer.priority || 0) - (a.offer.priority || 0);
    if (priorityDiff !== 0) return priorityDiff;

    const discountDiff = b.discountCents - a.discountCents;
    if (discountDiff !== 0) return discountDiff;

    const bCreated = b.offer.createdAt ? new Date(b.offer.createdAt).getTime() : 0;
    const aCreated = a.offer.createdAt ? new Date(a.offer.createdAt).getTime() : 0;
    return bCreated - aCreated;
};

exports.selectBestOffer = (offers, { itemId, categoryId, price, now = new Date() }) => {
    const originalPriceCents = toCents(price);
    const candidates = offers
        .filter(offer => isOfferActiveAt(offer, now) && matchesTarget(offer, { itemId, categoryId }))
        .map(offer => ({
            offer,
            discountCents: calculateDiscountCents(offer, originalPriceCents),
        }))
        .sort(compareCandidates);

    const best = candidates[0] || null;
    const discountCents = best ? best.discountCents : 0;
    const finalPriceCents = Math.max(0, originalPriceCents - discountCents);

    return {
        originalPrice: fromCents(originalPriceCents),
        discountAmount: fromCents(discountCents),
        finalPrice: fromCents(finalPriceCents),
        offer: best ? toPublicView(best.offer) : null,
    };
};

exports.resolveBestOfferForItem = async ({
    restaurantId,
    itemId,
    categoryId,
    price,
    now = new Date(),
}) => {
    const offers = await offerRepo.listActiveOffersForTargets(
        restaurantId,
        { itemId, categoryId },
        now
    );

    return exports.selectBestOffer(offers, { itemId, categoryId, price, now });
};

exports.createOffer = async (restaurant, data) => {
    assertOfferInvariants(data);
    const target = await resolveTarget(restaurant._id, data);

    const offer = await offerRepo.createOffer({
        restaurantId: restaurant._id,
        title: data.title,
        description: data.description ?? null,
        targetType: data.targetType,
        itemId: target.itemId,
        categoryId: target.categoryId,
        discountType: data.discountType,
        discountValue: data.discountValue,
        startsAt: data.startsAt ?? null,
        endsAt: data.endsAt ?? null,
        priority: data.priority ?? 0,
    });

    return toManagementView(offer);
};

exports.listOffersForManagement = async (restaurant, query) => {
    const parsedQuery = managedOfferListQuerySchema.safeParse(query);
    if (!parsedQuery.success) {
        throw new AppError(400, "Invalid offer filters");
    }

    const { targetType, isActive } = parsedQuery.data;
    const offers = await offerRepo.listOffers({
        restaurantId: restaurant._id,
        ...(targetType && { targetType }),
        ...(isActive !== undefined && { isActive }),
    });

    return offers.map(toManagementView);
};

exports.listPublicOffers = async restaurantId => {
    await restaurantService.getPublicRestaurant(restaurantId);

    const offers = await offerRepo.listActiveOffers(restaurantId);

    return offers.map(toPublicView);
};

exports.updateOffer = async (restaurant, offerId, data) => {
    assertObjectId(offerId, "offer");

    const filteredData = Object.fromEntries(
        Object.entries(data).filter(([key]) => UPDATABLE_FIELDS.includes(key))
    );
    if (Object.keys(filteredData).length === 0) {
        throw new AppError(400, "No valid fields provided for update");
    }

    const existing = await offerRepo.getOfferForRestaurant(restaurant._id, offerId);
    if (!existing) throw new AppError(404, "Offer not found");

    assertOfferInvariants({
        discountType: filteredData.discountType ?? existing.discountType,
        discountValue: filteredData.discountValue ?? existing.discountValue,
        startsAt: filteredData.startsAt ?? existing.startsAt,
        endsAt: filteredData.endsAt ?? existing.endsAt,
    });

    const updated = await offerRepo.updateOffer(
        { _id: offerId, restaurantId: restaurant._id },
        { $set: filteredData }
    );
    if (!updated) throw new AppError(404, "Offer not found");

    return toManagementView(updated);
};

exports.setOfferStatus = async (restaurant, offerId, isActive) => {
    assertObjectId(offerId, "offer");

    const offer = await offerRepo.updateOffer(
        { _id: offerId, restaurantId: restaurant._id },
        { $set: { isActive } }
    );
    if (!offer) throw new AppError(404, "Offer not found");

    return toManagementView(offer);
};

exports.deleteOffer = async (restaurant, offerId) => {
    assertObjectId(offerId, "offer");

    const deleted = await offerRepo.deleteOffer({
        _id: offerId,
        restaurantId: restaurant._id,
    });
    if (!deleted) throw new AppError(404, "Offer not found");

    return deleted;
};
