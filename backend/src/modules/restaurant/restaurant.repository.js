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
