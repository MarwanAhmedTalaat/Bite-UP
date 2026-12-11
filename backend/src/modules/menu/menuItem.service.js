const mongoose = require("mongoose");

const itemRepo = require("./menuItem.repository");
const categoryRepo = require("./menuCategory.repository");
const restaurantService = require("../restaurant/restaurant.service");
const AppError = require("../../core/utils/AppError");
const {
    publicItemListQuerySchema,
    managedItemListQuerySchema,
} = require("./menu.validation");

const UPDATABLE_FIELDS = ["name", "description", "price", "prepTimeMinutes", "comboComponents"];

const assertMenuItemId = id => {
    if (!mongoose.Types.ObjectId.isValid(id)) {
        throw new AppError(400, "Invalid menu item id");
    }
};

const resolveCategory = async (restaurantId, categoryId) => {
    if (!mongoose.Types.ObjectId.isValid(categoryId)) {
        throw new AppError(400, "Invalid category id");
    }

    const category = await categoryRepo.getCategoryForRestaurant(restaurantId, categoryId);
    if (!category) throw new AppError(404, "Category not found");

    return category;
};

const validateComponents = async (restaurantId, components) => {
    const itemIds = components.map(component => component.itemId);

    for (const id of itemIds) {
        if (!mongoose.Types.ObjectId.isValid(id)) {
            throw new AppError(400, "Invalid combo component id");
        }
    }

    if (new Set(itemIds).size !== itemIds.length) {
        throw new AppError(400, "Combo components must reference distinct items");
    }

    const componentItems = await itemRepo.getItemsByIds(restaurantId, itemIds);
    const itemsById = new Map(
        componentItems.map(item => [item._id.toString(), item])
    );

    for (const id of itemIds) {
        const componentItem = itemsById.get(id);
        if (!componentItem || componentItem.type !== "regular") {
            throw new AppError(400, "Combo components must be regular items of this restaurant");
        }
    }

    return components.map(component => ({
        itemId: component.itemId,
        quantity: component.quantity,
    }));
};

const expandComponents = async (restaurantId, items) => {
    const componentIds = new Set();
    for (const item of items) {
        if (item.type === "combo") {
            for (const component of item.comboComponents || []) {
                componentIds.add(component.itemId.toString());
            }
        }
    }

    if (componentIds.size === 0) return [];

    return itemRepo.getItemsByIds(restaurantId, [...componentIds]);
};

const toPublicView = (item, componentItems) => {
    const view = {
        _id: item._id,
        categoryId: item.categoryId,
        type: item.type,
        name: item.name,
        description: item.description,
        price: item.price,
        prepTimeMinutes: item.prepTimeMinutes,
    };

    if (item.type === "combo") {
        const itemsById = new Map(
            componentItems.map(component => [component._id.toString(), component])
        );

        view.comboComponents = (item.comboComponents || []).map(component => {
            const componentItem = itemsById.get(component.itemId.toString());

            return {
                itemId: component.itemId,
                name: componentItem ? componentItem.name : null,
                price: componentItem ? componentItem.price : null,
                quantity: component.quantity,
            };
        });
    }

    return view;
};

const toManagementView = item => ({
    _id: item._id,
    categoryId: item.categoryId,
    type: item.type,
    name: item.name,
    description: item.description,
    price: item.price,
    isAvailable: item.isAvailable,
    prepTimeMinutes: item.prepTimeMinutes,
    comboComponents: item.type === "combo" ? item.comboComponents || [] : [],
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
});

exports.createItem = async (restaurant, data) => {
    await resolveCategory(restaurant._id, data.categoryId);

    const itemData = {
        restaurantId: restaurant._id,
        categoryId: data.categoryId,
        type: data.type,
        name: data.name,
        description: data.description ?? null,
        price: data.price,
        prepTimeMinutes: data.prepTimeMinutes ?? null,
    };

    if (data.type === "combo") {
        itemData.comboComponents = await validateComponents(
            restaurant._id,
            data.comboComponents
        );
    }

    const item = await itemRepo.createItem(itemData);

    return toManagementView(item);
};

exports.listItemsForManagement = async (restaurant, query) => {
    const parsedQuery = managedItemListQuerySchema.safeParse(query);
    if (!parsedQuery.success) {
        throw new AppError(400, "Invalid menu item filters");
    }

    const { categoryId, type } = parsedQuery.data;
    if (categoryId) await resolveCategory(restaurant._id, categoryId);

    const items = await itemRepo.listItems({
        restaurantId: restaurant._id,
        ...(categoryId && { categoryId }),
        ...(type && { type }),
    });

    return items.map(toManagementView);
};

exports.listPublicItems = async (restaurantId, query) => {
    await restaurantService.getPublicRestaurant(restaurantId);

    const parsedQuery = publicItemListQuerySchema.safeParse(query);
    if (!parsedQuery.success) {
        throw new AppError(400, "Invalid menu item filters");
    }

    const { categoryId } = parsedQuery.data;
    if (categoryId) {
        const category = await resolveCategory(restaurantId, categoryId);
        if (!category.isActive) throw new AppError(404, "Category not found");
    }

    const categoryIds = categoryId
        ? [categoryId]
        : (await categoryRepo.listActiveCategories(restaurantId)).map(
            category => category._id
        );

    if (categoryIds.length === 0) return [];

    const items = await itemRepo.listAvailableItems(restaurantId, categoryIds);
    const componentItems = await expandComponents(restaurantId, items);

    return items.map(item => toPublicView(item, componentItems));
};

exports.getPublicItem = async (restaurantId, itemId) => {
    await restaurantService.getPublicRestaurant(restaurantId);
    assertMenuItemId(itemId);

    const item = await itemRepo.getItemForRestaurant(restaurantId, itemId);
    if (!item || !item.isAvailable) {
        throw new AppError(404, "Menu item not found");
    }

    const category = await categoryRepo.getCategoryForRestaurant(
        restaurantId,
        item.categoryId
    );
    if (!category || !category.isActive) {
        throw new AppError(404, "Menu item not found");
    }

    const componentItems = await expandComponents(restaurantId, [item]);

    return toPublicView(item, componentItems);
};

exports.updateItem = async (restaurant, itemId, data) => {
    assertMenuItemId(itemId);

    const filteredData = Object.fromEntries(
        Object.entries(data).filter(([key]) => UPDATABLE_FIELDS.includes(key))
    );
    if (Object.keys(filteredData).length === 0) {
        throw new AppError(400, "No valid fields provided for update");
    }

    const item = await itemRepo.getItemForRestaurant(restaurant._id, itemId);
    if (!item) throw new AppError(404, "Menu item not found");

    if (filteredData.comboComponents) {
        if (item.type !== "combo") {
            throw new AppError(400, "Only combo items can have components");
        }
        filteredData.comboComponents = await validateComponents(
            restaurant._id,
            filteredData.comboComponents
        );
    }

    const updated = await itemRepo.updateItem(
        { _id: itemId, restaurantId: restaurant._id },
        { $set: filteredData }
    );
    if (!updated) throw new AppError(404, "Menu item not found");

    return toManagementView(updated);
};

exports.setItemAvailability = async (restaurant, itemId, isAvailable) => {
    assertMenuItemId(itemId);

    const item = await itemRepo.updateItem(
        { _id: itemId, restaurantId: restaurant._id },
        { $set: { isAvailable } }
    );
    if (!item) throw new AppError(404, "Menu item not found");

    return toManagementView(item);
};

exports.deleteItem = async (restaurant, itemId) => {
    assertMenuItemId(itemId);

    const item = await itemRepo.getItemForRestaurant(restaurant._id, itemId);
    if (!item) throw new AppError(404, "Menu item not found");

    if (item.type === "regular") {
        const referencingCombos = await itemRepo.countCombosReferencing(
            restaurant._id,
            item._id
        );
        if (referencingCombos > 0) {
            throw new AppError(409, "Item is a component of an existing combo");
        }
    }

    const deleted = await itemRepo.deleteItem({
        _id: item._id,
        restaurantId: restaurant._id,
    });
    if (!deleted) throw new AppError(404, "Menu item not found");

    return deleted;
};
