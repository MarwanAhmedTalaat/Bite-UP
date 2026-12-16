const Restaurant = require("./restaurant.model");

exports.createRestaurant = async (data, session = null) => {
    const options = session ? { session } : {};
    const [restaurant] = await Restaurant.create([data], options);
    return restaurant;
};

exports.makeOwnerRestaurantsPublic = async (ownerId, session = null) => {
    const options = session ? { session } : {};

    return Restaurant.updateMany(
        { ownerId, adminStatus: "active" },
        { $set: { isPublic: true } },
        options
    );
};

const PUBLIC_FIELDS = "name description contactPhone address logoUrl coverImageUrl isOpen";

const publicFilter = isOpen => ({
    adminStatus: "active",
    isPublic: true,
    ...(isOpen !== undefined && { isOpen }),
});

exports.getRestaurantById = async (id, session = null) => {
    const query = Restaurant.findById(id);

    if (session) query.session(session);
    return query.lean();
};

exports.getPublicRestaurantById = async (id) => {
    return Restaurant.findOne({ _id: id, adminStatus: "active", isPublic: true })
        .select(PUBLIC_FIELDS)
        .lean();
};

exports.listPublicRestaurants = async ({ isOpen, skip, limit }) => {
    return Restaurant.find(publicFilter(isOpen))
        .sort({ name: 1 })
        .skip(skip)
        .limit(limit)
        .select(PUBLIC_FIELDS)
        .lean();
};

exports.countPublicRestaurants = async ({ isOpen }) => {
    return Restaurant.countDocuments(publicFilter(isOpen));
};

exports.getRestaurantsByOwner = async (ownerId) => {
    return Restaurant.find({ ownerId })
        .sort({ name: 1 })
        .lean();
};

exports.countRestaurants = async (filter = {}) => {
    return Restaurant.countDocuments(filter);
};

exports.listRestaurantsForAdmin = async (
    filter = {},
    { skip = 0, limit = 20 } = {}
) => {
    return Restaurant.find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean();
};

exports.updateRestaurant = async (filter, update, session = null) => {
    const options = {
        returnDocument: "after",
        runValidators: true,
        ...(session && { session }),
    };

    return Restaurant.findOneAndUpdate(filter, update, options).lean();
};
