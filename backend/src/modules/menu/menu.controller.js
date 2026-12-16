const catchAsync = require("../../core/utils/catchAsync");
const categoryService = require("./menuCategory.service");
const itemService = require("./menuItem.service");

exports.listPublicCategories = catchAsync(async (req, res) => {
    const categories = await categoryService.listPublicCategories(
        req.params.restaurantId
    );

    return res.status(200).json({
        success: true,
        results: categories.length,
        data: { categories },
    });
});

exports.listPublicItems = catchAsync(async (req, res) => {
    const items = await itemService.listPublicItems(
        req.params.restaurantId,
        req.query
    );

    return res.status(200).json({
        success: true,
        results: items.length,
        data: { items },
    });
});

exports.getPublicItem = catchAsync(async (req, res) => {
    const item = await itemService.getPublicItem(
        req.params.restaurantId,
        req.params.itemId
    );

    return res.status(200).json({
        success: true,
        data: { item },
    });
});

exports.getSmartSuggestions = catchAsync(async (req, res) => {
    const result = await itemService.getSmartSuggestions(
        req.params.restaurantId,
        req.query
    );

    return res.status(200).json({
        success: true,
        results: result.suggestions.length,
        data: result,
    });
});

exports.createCategory = catchAsync(async (req, res) => {
    const category = await categoryService.createCategory(req.restaurant, req.body);

    return res.status(201).json({
        success: true,
        data: { category },
    });
});

exports.listCategoriesForManagement = catchAsync(async (req, res) => {
    const categories = await categoryService.listCategoriesForManagement(
        req.restaurant
    );

    return res.status(200).json({
        success: true,
        results: categories.length,
        data: { categories },
    });
});

exports.updateCategory = catchAsync(async (req, res) => {
    const category = await categoryService.updateCategory(
        req.restaurant,
        req.params.categoryId,
        req.body
    );

    return res.status(200).json({
        success: true,
        data: { category },
    });
});

exports.deleteCategory = catchAsync(async (req, res) => {
    await categoryService.deleteCategory(req.restaurant, req.params.categoryId);

    return res.status(204).end();
});

exports.createItem = catchAsync(async (req, res) => {
    const item = await itemService.createItem(req.restaurant, req.body);

    return res.status(201).json({
        success: true,
        data: { item },
    });
});

exports.listItemsForManagement = catchAsync(async (req, res) => {
    const items = await itemService.listItemsForManagement(
        req.restaurant,
        req.query
    );

    return res.status(200).json({
        success: true,
        results: items.length,
        data: { items },
    });
});

exports.updateItem = catchAsync(async (req, res) => {
    const item = await itemService.updateItem(
        req.restaurant,
        req.params.itemId,
        req.body
    );

    return res.status(200).json({
        success: true,
        data: { item },
    });
});

exports.setItemAvailability = catchAsync(async (req, res) => {
    const item = await itemService.setItemAvailability(
        req.restaurant,
        req.params.itemId,
        req.body.isAvailable
    );

    return res.status(200).json({
        success: true,
        data: { item },
    });
});

exports.deleteItem = catchAsync(async (req, res) => {
    await itemService.deleteItem(req.restaurant, req.params.itemId);

    return res.status(204).end();
});

exports.createItemImageUploadUrl = catchAsync(async (req, res) => {
    const result = await itemService.createItemImageUploadUrl(
        req.restaurant,
        req.body
    );

    return res.status(200).json({
        success: true,
        data: result,
    });
});
