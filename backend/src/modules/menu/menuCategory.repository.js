const MenuCategory = require("./menuCategory.model");

exports.createCategory = async (data, session = null) => {
    const options = session ? { session } : {};
    const [category] = await MenuCategory.create([data], options);
    return category;
};

exports.getCategoryById = async (id, session = null) => {
    const query = MenuCategory.findById(id);

    if (session) query.session(session);
    return query.lean();
};

exports.getCategoryForRestaurant = async (restaurantId, categoryId) => {
    return MenuCategory.findOne({ _id: categoryId, restaurantId }).lean();
};

exports.listActiveCategories = async (restaurantId) => {
    return MenuCategory.find({ restaurantId, isActive: true })
        .sort({ sortOrder: 1, name: 1 })
        .lean();
};

exports.listCategories = async (restaurantId) => {
    return MenuCategory.find({ restaurantId })
        .sort({ sortOrder: 1, name: 1 })
        .lean();
};

exports.updateCategory = async (filter, update, session = null) => {
    const options = {
        returnDocument: "after",
        runValidators: true,
        ...(session && { session }),
    };

    return MenuCategory.findOneAndUpdate(filter, update, options).lean();
};

exports.deleteCategory = async (filter) => {
    return MenuCategory.findOneAndDelete(filter).lean();
};

exports.countCategories = async filter => {
    return MenuCategory.countDocuments(filter);
};
