const mongoose = require("mongoose");

const categoryRepo = require("./menuCategory.repository");
const itemRepo = require("./menuItem.repository");
const restaurantService = require("../restaurant/restaurant.service");
const AppError = require("../../core/utils/AppError");

const UPDATABLE_FIELDS = ["name", "description", "sortOrder", "isActive"];

const assertCategoryId = id => {
    if (!mongoose.Types.ObjectId.isValid(id)) {
        throw new AppError(400, "Invalid category id");
    }
};

const toPublicView = category => ({
    _id: category._id,
    name: category.name,
    description: category.description,
    sortOrder: category.sortOrder,
});

const toManagementView = category => ({
    _id: category._id,
    name: category.name,
    description: category.description,
    sortOrder: category.sortOrder,
    isActive: category.isActive,
    createdAt: category.createdAt,
    updatedAt: category.updatedAt,
});

exports.createCategory = async (restaurant, data) => {
    try {
        const category = await categoryRepo.createCategory({
            restaurantId: restaurant._id,
            ...data,
        });

        return toManagementView(category);
    } catch (error) {
        if (error.code === 11000) {
            throw new AppError(409, "Category name already exists for this restaurant");
        }
        throw error;
    }
};

exports.listPublicCategories = async restaurantId => {
    await restaurantService.getPublicRestaurant(restaurantId);

    const categories = await categoryRepo.listActiveCategories(restaurantId);

    return categories.map(toPublicView);
};

exports.listCategoriesForManagement = async restaurant => {
    const categories = await categoryRepo.listCategories(restaurant._id);

    return categories.map(toManagementView);
};

exports.updateCategory = async (restaurant, categoryId, data) => {
    assertCategoryId(categoryId);

    const filteredData = Object.fromEntries(
        Object.entries(data).filter(([key]) => UPDATABLE_FIELDS.includes(key))
    );
    if (Object.keys(filteredData).length === 0) {
        throw new AppError(400, "No valid fields provided for update");
    }

    try {
        const category = await categoryRepo.updateCategory(
            { _id: categoryId, restaurantId: restaurant._id },
            { $set: filteredData }
        );

        if (!category) throw new AppError(404, "Category not found");

        return toManagementView(category);
    } catch (error) {
        if (error.code === 11000) {
            throw new AppError(409, "Category name already exists for this restaurant");
        }
        throw error;
    }
};

exports.deleteCategory = async (restaurant, categoryId) => {
    assertCategoryId(categoryId);

    const category = await categoryRepo.getCategoryForRestaurant(
        restaurant._id,
        categoryId
    );
    if (!category) throw new AppError(404, "Category not found");

    const itemCount = await itemRepo.countItemsForCategory(
        restaurant._id,
        category._id
    );
    if (itemCount > 0) {
        throw new AppError(409, "Remove the category's items before deleting it");
    }

    const deleted = await categoryRepo.deleteCategory({
        _id: category._id,
        restaurantId: restaurant._id,
    });
    if (!deleted) throw new AppError(404, "Category not found");

    return deleted;
};
