const Offer = require("./offer.model");

const activeWindowFilter = (now = new Date()) => ({
    isActive: true,
    $and: [
        { $or: [{ startsAt: null }, { startsAt: { $lte: now } }] },
        { $or: [{ endsAt: null }, { endsAt: { $gt: now } }] },
    ],
});

exports.createOffer = async (data, session = null) => {
    const options = session ? { session } : {};
    const [offer] = await Offer.create([data], options);
    return offer;
};

exports.getOfferForRestaurant = async (restaurantId, offerId) => {
    return Offer.findOne({ _id: offerId, restaurantId }).lean();
};

exports.listOffers = async (filter) => {
    return Offer.find(filter)
        .sort({ priority: -1, createdAt: -1 })
        .lean();
};

exports.listActiveOffers = async (restaurantId, now = new Date()) => {
    return Offer.find({
        restaurantId,
        ...activeWindowFilter(now),
    })
        .sort({ priority: -1, createdAt: -1 })
        .lean();
};

exports.listActiveOffersForTargets = async (
    restaurantId,
    { itemId, categoryId },
    now = new Date()
) => {
    return Offer.find({
        restaurantId,
        $or: [
            { targetType: "item", itemId },
            { targetType: "category", categoryId },
            { targetType: "restaurant" },
        ],
        ...activeWindowFilter(now),
    })
        .sort({ priority: -1, createdAt: -1 })
        .lean();
};

exports.updateOffer = async (filter, update, session = null) => {
    const options = {
        returnDocument: "after",
        runValidators: true,
        ...(session && { session }),
    };

    return Offer.findOneAndUpdate(filter, update, options).lean();
};

exports.deleteOffer = async (filter) => {
    return Offer.findOneAndDelete(filter).lean();
};

exports.countOffers = async filter => {
    return Offer.countDocuments(filter);
};
