const MenuItem = require("./menuItem.model");

exports.createItem = async (data, session = null) => {
    const options = session ? { session } : {};
    const [item] = await MenuItem.create([data], options);
    return item;
};

exports.getItemForRestaurant = async (restaurantId, itemId) => {
    return MenuItem.findOne({ _id: itemId, restaurantId }).lean();
};

exports.listItems = async (filter) => {
    return MenuItem.find(filter)
        .sort({ name: 1 })
        .lean();
};

exports.listAvailableItems = async (restaurantId, categoryIds) => {
    return MenuItem.find({
        restaurantId,
        categoryId: { $in: categoryIds },
        isAvailable: true,
    })
        .sort({ name: 1 })
        .lean();
};

exports.findAvailableItemInCategory = async (restaurantId, categoryId, itemId) => {
    return MenuItem.findOne({
        _id: itemId,
        restaurantId,
        categoryId,
        isAvailable: true,
    }).lean();
};

exports.getItemsByIds = async (restaurantId, itemIds) => {
    return MenuItem.find({ _id: { $in: itemIds }, restaurantId }).lean();
};

exports.countItemsForCategory = async (restaurantId, categoryId) => {
    return MenuItem.countDocuments({ restaurantId, categoryId });
};

exports.countCombosReferencing = async (restaurantId, itemId) => {
    return MenuItem.countDocuments({
        restaurantId,
        "comboComponents.itemId": itemId,
    });
};

exports.updateItem = async (filter, update, session = null) => {
    const options = {
        returnDocument: "after",
        runValidators: true,
        ...(session && { session }),
    };

    return MenuItem.findOneAndUpdate(filter, update, options).lean();
};

exports.deleteItem = async (filter) => {
    return MenuItem.findOneAndDelete(filter).lean();
};

exports.countItems = async filter => {
    return MenuItem.countDocuments(filter);
};
