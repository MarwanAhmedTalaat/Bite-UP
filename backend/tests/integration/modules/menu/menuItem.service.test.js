const mongoose = require("mongoose");

const service = require("../../../../src/modules/menu/menuItem.service");
const itemRepo = require("../../../../src/modules/menu/menuItem.repository");
const categoryRepo = require("../../../../src/modules/menu/menuCategory.repository");
const restaurantService = require("../../../../src/modules/restaurant/restaurant.service");
const publicStorage = require("../../../../src/core/storage/publicStorage");
const AppError = require("../../../../src/core/utils/AppError");

jest.mock("../../../../src/modules/menu/menuItem.repository", () => ({
    createItem: jest.fn(),
    getItemForRestaurant: jest.fn(),
    listItems: jest.fn(),
    listAvailableItems: jest.fn(),
    findAvailableItemInCategory: jest.fn(),
    getItemsByIds: jest.fn(),
    updateItem: jest.fn(),
    deleteItem: jest.fn(),
    countItemsForCategory: jest.fn(),
    countCombosReferencing: jest.fn(),
}));
jest.mock("../../../../src/modules/menu/menuCategory.repository", () => ({
    getCategoryForRestaurant: jest.fn(),
    listActiveCategories: jest.fn(),
    updateCategory: jest.fn(),
    getCategoryById: jest.fn(),
}));
jest.mock("../../../../src/modules/restaurant/restaurant.service", () => ({
    getPublicRestaurant: jest.fn(),
}));
jest.mock("../../../../src/core/storage/publicStorage", () => ({
    buildPublicImageKey: jest.requireActual(
        "../../../../src/core/storage/publicStorage"
    ).buildPublicImageKey,
    createImageUploadUrl: jest.fn(),
    removePublicImages: jest.fn(),
}));

describe("Menu Item Service", () => {
    const restaurantId = new mongoose.Types.ObjectId();
    const categoryId = new mongoose.Types.ObjectId();
    const itemId = new mongoose.Types.ObjectId();
    const componentId = new mongoose.Types.ObjectId();

    const restaurant = { _id: restaurantId, ownerId: new mongoose.Types.ObjectId() };
    const activeCategory = { _id: categoryId, restaurantId, name: "Grills", isActive: true };

    const makeItem = (overrides = {}) => ({
        _id: itemId,
        restaurantId,
        categoryId,
        type: "regular",
        name: "Burger",
        description: null,
        price: 25.5,
        isAvailable: true,
        prepTimeMinutes: null,
        comboComponents: undefined,
        createdAt: new Date("2026-01-01T00:00:00.000Z"),
        updatedAt: new Date("2026-01-01T00:00:00.000Z"),
        ...overrides,
    });

    const regularPayload = {
        type: "regular",
        categoryId: categoryId.toString(),
        name: "Burger",
        price: 25.5,
    };
    const comboPayload = {
        type: "combo",
        categoryId: categoryId.toString(),
        name: "Family Meal",
        price: 60,
        comboComponents: [
            { itemId: componentId.toString(), quantity: 2 },
            { itemId: itemId.toString(), quantity: 1 },
        ],
    };

    beforeEach(() => {
        jest.clearAllMocks();
        restaurantService.getPublicRestaurant.mockResolvedValue({
            _id: restaurantId,
            name: "Nubaria Grill",
        });
        categoryRepo.getCategoryForRestaurant.mockResolvedValue(activeCategory);
        categoryRepo.listActiveCategories.mockResolvedValue([activeCategory]);
        itemRepo.createItem.mockImplementation(async data => ({ _id: itemId, ...data }));
        itemRepo.updateItem.mockResolvedValue(makeItem());
        itemRepo.countCombosReferencing.mockResolvedValue(0);
    });

    describe("createItem", () => {
        it("should create a regular item scoped to the verified restaurant", async () => {
            const item = await service.createItem(restaurant, regularPayload);

            expect(categoryRepo.getCategoryForRestaurant).toHaveBeenCalledWith(
                restaurantId,
                categoryId.toString()
            );
            expect(itemRepo.createItem).toHaveBeenCalledWith({
                restaurantId,
                categoryId: categoryId.toString(),
                type: "regular",
                name: "Burger",
                description: null,
                price: 25.5,
                prepTimeMinutes: null,
                imageUrl: null,
            });
            expect(item.type).toBe("regular");
        });

        it("should store a provided public image URL on the item", async () => {
            const imageUrl =
                "https://media.example.test/restaurants/r-1/menu-items/burger.png";

            await service.createItem(restaurant, { ...regularPayload, imageUrl });

            expect(itemRepo.createItem).toHaveBeenCalledWith(
                expect.objectContaining({ imageUrl })
            );
        });

        it("should reject categories outside the restaurant uniformly", async () => {
            categoryRepo.getCategoryForRestaurant.mockResolvedValue(null);

            await expect(service.createItem(restaurant, regularPayload)).rejects.toMatchObject({
                status: 404,
                message: "Category not found",
            });

            expect(itemRepo.createItem).not.toHaveBeenCalled();
        });

        it("should create a combo with validated regular components", async () => {
            itemRepo.getItemsByIds.mockResolvedValue([
                makeItem({ _id: componentId, name: "Burger", price: 25.5 }),
                makeItem({ _id: itemId, name: "Fries", price: 10 }),
            ]);

            const item = await service.createItem(restaurant, comboPayload);

            expect(itemRepo.getItemsByIds).toHaveBeenCalledWith(restaurantId, [
                componentId.toString(),
                itemId.toString(),
            ]);
            expect(itemRepo.createItem).toHaveBeenCalledWith(
                expect.objectContaining({
                    type: "combo",
                    comboComponents: [
                        { itemId: componentId.toString(), quantity: 2 },
                        { itemId: itemId.toString(), quantity: 1 },
                    ],
                })
            );
            expect(item.comboComponents).toHaveLength(2);
        });

        it("should reject combos referencing missing or foreign items", async () => {
            itemRepo.getItemsByIds.mockResolvedValue([makeItem({ _id: componentId })]);

            await expect(service.createItem(restaurant, comboPayload)).rejects.toMatchObject({
                status: 400,
                message: "Combo components must be regular items of this restaurant",
            });

            expect(itemRepo.createItem).not.toHaveBeenCalled();
        });

        it("should reject combos referencing other combos", async () => {
            itemRepo.getItemsByIds.mockResolvedValue([
                makeItem({ _id: componentId, type: "combo" }),
                makeItem(),
            ]);

            await expect(service.createItem(restaurant, comboPayload)).rejects.toMatchObject({
                status: 400,
                message: "Combo components must be regular items of this restaurant",
            });
        });

        it("should reject duplicate component references", async () => {
            const duplicatePayload = {
                ...comboPayload,
                comboComponents: [
                    { itemId: componentId.toString(), quantity: 1 },
                    { itemId: componentId.toString(), quantity: 2 },
                ],
            };

            await expect(service.createItem(restaurant, duplicatePayload)).rejects.toMatchObject({
                status: 400,
            });

            expect(itemRepo.getItemsByIds).not.toHaveBeenCalled();
        });

        it("should reject malformed category or component ids", async () => {
            for (const payload of [
                { ...regularPayload, categoryId: "not-an-id" },
                {
                    ...comboPayload,
                    comboComponents: [
                        { itemId: "not-an-id", quantity: 1 },
                        { itemId: itemId.toString(), quantity: 1 },
                    ],
                },
            ]) {
                await expect(service.createItem(restaurant, payload)).rejects.toMatchObject({
                    status: 400,
                });
            }

            expect(itemRepo.createItem).not.toHaveBeenCalled();
        });
    });

    describe("listItemsForManagement", () => {
        it("should normalize missing component arrays in management views", async () => {
            itemRepo.listItems.mockResolvedValue([
                makeItem({
                    type: "combo",
                    comboComponents: undefined,
                    name: "Legacy Combo",
                }),
            ]);

            const [item] = await service.listItemsForManagement(restaurant, {});

            expect(item.comboComponents).toEqual([]);
        });

        it("should list every item of the verified restaurant", async () => {
            itemRepo.listItems.mockResolvedValue([makeItem()]);

            const items = await service.listItemsForManagement(restaurant, {});

            expect(itemRepo.listItems).toHaveBeenCalledWith({ restaurantId });
            expect(items).toHaveLength(1);
        });

        it("should scope optional category and type filters to the restaurant", async () => {
            itemRepo.listItems.mockResolvedValue([]);

            await service.listItemsForManagement(restaurant, {
                categoryId: categoryId.toString(),
                type: "combo",
            });

            expect(categoryRepo.getCategoryForRestaurant).toHaveBeenCalledWith(
                restaurantId,
                categoryId.toString()
            );
            expect(itemRepo.listItems).toHaveBeenCalledWith({
                restaurantId,
                categoryId: categoryId.toString(),
                type: "combo",
            });
        });

        it("should reject filters referencing foreign categories", async () => {
            categoryRepo.getCategoryForRestaurant.mockResolvedValue(null);

            await expect(
                service.listItemsForManagement(restaurant, { categoryId: categoryId.toString() })
            ).rejects.toMatchObject({ status: 404, message: "Category not found" });

            expect(itemRepo.listItems).not.toHaveBeenCalled();
        });

        it("should reject invalid filters", async () => {
            for (const query of [{ type: "special" }, { isAvailable: "false" }]) {
                await expect(service.listItemsForManagement(restaurant, query)).rejects.toMatchObject({
                    status: 400,
                });
            }

            expect(itemRepo.listItems).not.toHaveBeenCalled();
        });
    });

    describe("listPublicItems", () => {
        it("should reuse the public restaurant gate for hidden restaurants", async () => {
            restaurantService.getPublicRestaurant.mockRejectedValue(
                new AppError(404, "Restaurant not found")
            );

            await expect(service.listPublicItems(restaurantId.toString(), {})).rejects.toMatchObject({
                status: 404,
            });

            expect(itemRepo.listAvailableItems).not.toHaveBeenCalled();
        });

        it("should reject invalid public item filters", async () => {
            await expect(
                service.listPublicItems(restaurantId.toString(), { isAvailable: "false" })
            ).rejects.toMatchObject({
                status: 400,
                message: "Invalid menu item filters",
            });

            expect(categoryRepo.listActiveCategories).not.toHaveBeenCalled();
        });

        it("should tolerate legacy combos without stored component arrays", async () => {
            itemRepo.listAvailableItems.mockResolvedValue([
                makeItem({
                    type: "combo",
                    comboComponents: undefined,
                    name: "Legacy Combo",
                    price: 40,
                }),
            ]);

            const items = await service.listPublicItems(restaurantId.toString(), {});

            expect(items[0].comboComponents).toEqual([]);
            expect(itemRepo.getItemsByIds).not.toHaveBeenCalled();
        });

        it("should list available items across active categories", async () => {
            itemRepo.listAvailableItems.mockResolvedValue([
                makeItem(),
                makeItem({
                    _id: componentId,
                    type: "combo",
                    name: "Family Meal",
                    price: 60,
                    comboComponents: [
                        { itemId, quantity: 2 },
                        { itemId: componentId, quantity: 1 },
                    ],
                }),
            ]);
            itemRepo.getItemsByIds.mockResolvedValue([
                makeItem({ name: "Burger", price: 25.5 }),
                makeItem({ _id: componentId, name: "Fries", price: 10 }),
            ]);

            const items = await service.listPublicItems(restaurantId.toString(), {});

            expect(categoryRepo.listActiveCategories).toHaveBeenCalledWith(
                restaurantId.toString()
            );
            expect(itemRepo.listAvailableItems).toHaveBeenCalledWith(
                restaurantId.toString(),
                [categoryId]
            );
            expect(items).toHaveLength(2);
            expect(items[1].comboComponents).toEqual([
                { itemId, name: "Burger", price: 25.5, quantity: 2 },
                { itemId: componentId, name: "Fries", price: 10, quantity: 1 },
            ]);
        });

        it("should return no items when the restaurant has no active categories", async () => {
            categoryRepo.listActiveCategories.mockResolvedValue([]);

            const items = await service.listPublicItems(restaurantId.toString(), {});

            expect(items).toEqual([]);
            expect(itemRepo.listAvailableItems).not.toHaveBeenCalled();
        });

        it("should scope a category filter to active categories of the restaurant", async () => {
            itemRepo.listAvailableItems.mockResolvedValue([makeItem()]);

            const items = await service.listPublicItems(restaurantId.toString(), {
                categoryId: categoryId.toString(),
            });

            expect(itemRepo.listAvailableItems).toHaveBeenCalledWith(
                restaurantId.toString(),
                [categoryId.toString()]
            );
            expect(items).toHaveLength(1);
        });

        it("should reject category filters pointing at inactive or foreign categories", async () => {
            categoryRepo.getCategoryForRestaurant.mockResolvedValue(null);

            await expect(
                service.listPublicItems(restaurantId.toString(), { categoryId: categoryId.toString() })
            ).rejects.toMatchObject({ status: 404, message: "Category not found" });

            categoryRepo.getCategoryForRestaurant.mockResolvedValue({
                ...activeCategory,
                isActive: false,
            });

            await expect(
                service.listPublicItems(restaurantId.toString(), { categoryId: categoryId.toString() })
            ).rejects.toMatchObject({ status: 404, message: "Category not found" });

            expect(itemRepo.listAvailableItems).not.toHaveBeenCalled();
        });
    });

    describe("getPublicItem", () => {
        it("should return an available regular item inside an active category", async () => {
            itemRepo.getItemForRestaurant.mockResolvedValue(makeItem());

            const item = await service.getPublicItem(restaurantId.toString(), itemId.toString());

            expect(itemRepo.getItemForRestaurant).toHaveBeenCalledWith(
                restaurantId.toString(),
                itemId.toString()
            );
            expect(categoryRepo.getCategoryForRestaurant).toHaveBeenCalledWith(
                restaurantId.toString(),
                categoryId
            );
            expect(item).toEqual({
                _id: itemId,
                categoryId,
                type: "regular",
                name: "Burger",
                description: null,
                price: 25.5,
                prepTimeMinutes: null,
                imageUrl: null,
            });
        });

        it("should expand combo components for public combo details", async () => {
            itemRepo.getItemForRestaurant.mockResolvedValue(
                makeItem({
                    type: "combo",
                    name: "Family Meal",
                    price: 60,
                    comboComponents: [
                        { itemId, quantity: 2 },
                        { itemId: componentId, quantity: 1 },
                    ],
                })
            );
            itemRepo.getItemsByIds.mockResolvedValue([
                makeItem({ name: "Burger", price: 25.5 }),
                makeItem({ _id: componentId, name: "Fries", price: 10 }),
            ]);

            const item = await service.getPublicItem(restaurantId.toString(), itemId.toString());

            expect(item.comboComponents).toEqual([
                { itemId, name: "Burger", price: 25.5, quantity: 2 },
                { itemId: componentId, name: "Fries", price: 10, quantity: 1 },
            ]);
        });

        it("should null the details of components missing from the restaurant", async () => {
            itemRepo.getItemForRestaurant.mockResolvedValue(
                makeItem({
                    type: "combo",
                    name: "Family Meal",
                    price: 60,
                    comboComponents: [{ itemId, quantity: 2 }],
                })
            );
            itemRepo.getItemsByIds.mockResolvedValue([]);

            const item = await service.getPublicItem(restaurantId.toString(), itemId.toString());

            expect(item.comboComponents).toEqual([
                { itemId, name: null, price: null, quantity: 2 },
            ]);
        });

        it("should hide unavailable items uniformly", async () => {
            itemRepo.getItemForRestaurant.mockResolvedValue(null);

            await expect(
                service.getPublicItem(restaurantId.toString(), itemId.toString())
            ).rejects.toMatchObject({ status: 404, message: "Menu item not found" });
        });

        it("should hide items of inactive categories uniformly", async () => {
            itemRepo.getItemForRestaurant.mockResolvedValue(makeItem());
            categoryRepo.getCategoryForRestaurant.mockResolvedValue({
                ...activeCategory,
                isActive: false,
            });

            await expect(
                service.getPublicItem(restaurantId.toString(), itemId.toString())
            ).rejects.toMatchObject({ status: 404, message: "Menu item not found" });
        });

        it("should hide items of foreign categories uniformly", async () => {
            itemRepo.getItemForRestaurant.mockResolvedValue(makeItem());
            categoryRepo.getCategoryForRestaurant.mockResolvedValue(null);

            await expect(
                service.getPublicItem(restaurantId.toString(), itemId.toString())
            ).rejects.toMatchObject({ status: 404, message: "Menu item not found" });
        });

        it("should reuse the public restaurant gate", async () => {
            restaurantService.getPublicRestaurant.mockRejectedValue(
                new AppError(404, "Restaurant not found")
            );

            await expect(
                service.getPublicItem(restaurantId.toString(), itemId.toString())
            ).rejects.toMatchObject({ status: 404, message: "Restaurant not found" });

            expect(itemRepo.getItemForRestaurant).not.toHaveBeenCalled();
        });

        it("should reject malformed item ids", async () => {
            await expect(
                service.getPublicItem(restaurantId.toString(), "not-an-id")
            ).rejects.toMatchObject({ status: 400, message: "Invalid menu item id" });

            expect(itemRepo.getItemForRestaurant).not.toHaveBeenCalled();
        });
    });

    describe("updateItem", () => {
        it("should update allowed fields through a scoped filter", async () => {
            itemRepo.updateItem.mockResolvedValue(makeItem({ name: "Double Burger", price: 30 }));

            const item = await service.updateItem(restaurant, itemId.toString(), {
                name: "Double Burger",
                price: 30,
            });

            expect(itemRepo.updateItem).toHaveBeenCalledWith(
                { _id: itemId.toString(), restaurantId },
                { $set: { name: "Double Burger", price: 30 } }
            );
            expect(item.name).toBe("Double Burger");
        });

        it("should strip protected fields including type and references", async () => {
            await service.updateItem(restaurant, itemId, {
                name: "Double Burger",
                type: "combo",
                restaurantId: new mongoose.Types.ObjectId(),
                categoryId: new mongoose.Types.ObjectId(),
                isAvailable: false,
            });

            expect(itemRepo.updateItem).toHaveBeenCalledWith(
                { _id: itemId, restaurantId },
                { $set: { name: "Double Burger" } }
            );
        });

        it("should reject component updates on regular items", async () => {
            itemRepo.getItemForRestaurant.mockResolvedValue(makeItem());

            await expect(
                service.updateItem(restaurant, itemId, {
                    comboComponents: [
                        { itemId: componentId.toString(), quantity: 1 },
                        { itemId: itemId.toString(), quantity: 1 },
                    ],
                })
            ).rejects.toMatchObject({
                status: 400,
                message: "Only combo items can have components",
            });

            expect(itemRepo.updateItem).not.toHaveBeenCalled();
        });

        it("should validate and store updated combo components", async () => {
            itemRepo.getItemForRestaurant.mockResolvedValue(
                makeItem({ type: "combo", comboComponents: [{ itemId: componentId, quantity: 1 }, { itemId, quantity: 1 }] })
            );
            itemRepo.getItemsByIds.mockResolvedValue([
                makeItem({ _id: componentId, name: "Burger" }),
                makeItem({ _id: itemId, name: "Fries" }),
            ]);

            await service.updateItem(restaurant, itemId.toString(), {
                comboComponents: [{ itemId: componentId.toString(), quantity: 3 }],
            });

            expect(itemRepo.updateItem).toHaveBeenCalledWith(
                { _id: itemId.toString(), restaurantId },
                { $set: { comboComponents: [{ itemId: componentId.toString(), quantity: 3 }] } }
            );
        });

        it("should reject a combo referencing itself as a component", async () => {
            itemRepo.getItemForRestaurant.mockResolvedValue(
                makeItem({
                    type: "combo",
                    comboComponents: [
                        { itemId: componentId, quantity: 1 },
                        { itemId, quantity: 1 },
                    ],
                })
            );
            itemRepo.getItemsByIds.mockResolvedValue([
                makeItem({ _id: componentId, name: "Burger" }),
                makeItem({ type: "combo" }),
            ]);

            await expect(
                service.updateItem(restaurant, itemId.toString(), {
                    comboComponents: [
                        { itemId: componentId.toString(), quantity: 1 },
                        { itemId: itemId.toString(), quantity: 1 },
                    ],
                })
            ).rejects.toMatchObject({
                status: 400,
                message: "Combo components must be regular items of this restaurant",
            });

            expect(itemRepo.updateItem).not.toHaveBeenCalled();
        });

        it("should report items that vanish before the update completes", async () => {
            itemRepo.getItemForRestaurant.mockResolvedValue(makeItem());
            itemRepo.updateItem.mockResolvedValue(null);

            await expect(
                service.updateItem(restaurant, itemId.toString(), { price: 30 })
            ).rejects.toMatchObject({ status: 404, message: "Menu item not found" });
        });

        it("should report items outside the restaurant", async () => {
            itemRepo.getItemForRestaurant.mockResolvedValue(null);

            await expect(
                service.updateItem(restaurant, itemId.toString(), { name: "Double Burger" })
            ).rejects.toMatchObject({ status: 404, message: "Menu item not found" });

            expect(itemRepo.updateItem).not.toHaveBeenCalled();
        });

        it("should update the image URL and delete the replaced managed image", async () => {
            const oldImageUrl =
                "https://media.example.test/assets/restaurants/r-1/menu-items/old.png";
            const newImageUrl =
                "https://media.example.test/assets/restaurants/r-1/menu-items/new.png";
            itemRepo.getItemForRestaurant.mockResolvedValue(
                makeItem({ imageUrl: oldImageUrl })
            );
            itemRepo.updateItem.mockResolvedValue(
                makeItem({ imageUrl: newImageUrl })
            );
            const item = await service.updateItem(restaurant, itemId, {
                imageUrl: newImageUrl,
            });

            expect(itemRepo.updateItem).toHaveBeenCalledWith(
                { _id: itemId, restaurantId },
                { $set: { imageUrl: newImageUrl } }
            );
            expect(publicStorage.removePublicImages).toHaveBeenCalledWith([
                oldImageUrl,
            ]);
            expect(item.imageUrl).toBe(newImageUrl);
        });

        it("should reject an update without any allowed field", async () => {
            await expect(
                service.updateItem(restaurant, itemId.toString(), { isAvailable: false })
            ).rejects.toMatchObject({
                status: 400,
                message: "No valid fields provided for update",
            });

            expect(itemRepo.getItemForRestaurant).not.toHaveBeenCalled();
        });
    });

    describe("setItemAvailability", () => {
        it("should toggle availability through a scoped filter", async () => {
            itemRepo.updateItem.mockResolvedValue(makeItem({ isAvailable: false }));

            const item = await service.setItemAvailability(restaurant, itemId.toString(), false);

            expect(itemRepo.updateItem).toHaveBeenCalledWith(
                { _id: itemId.toString(), restaurantId },
                { $set: { isAvailable: false } }
            );
            expect(item.isAvailable).toBe(false);
        });

        it("should report items outside the restaurant", async () => {
            itemRepo.updateItem.mockResolvedValue(null);

            await expect(
                service.setItemAvailability(restaurant, itemId.toString(), true)
            ).rejects.toMatchObject({ status: 404, message: "Menu item not found" });
        });
    });

    describe("deleteItem", () => {
        it("should delete an unreferenced item through a scoped filter", async () => {
            itemRepo.getItemForRestaurant.mockResolvedValue(makeItem());
            itemRepo.deleteItem.mockResolvedValue(makeItem());

            await service.deleteItem(restaurant, itemId.toString());

            expect(itemRepo.deleteItem).toHaveBeenCalledWith({ _id: itemId, restaurantId });
        });

        it("should refuse to delete a regular item used as a combo component", async () => {
            itemRepo.getItemForRestaurant.mockResolvedValue(makeItem());
            itemRepo.countCombosReferencing.mockResolvedValue(2);

            await expect(service.deleteItem(restaurant, itemId.toString())).rejects.toMatchObject({
                status: 409,
                message: "Item is a component of an existing combo",
            });

            expect(itemRepo.deleteItem).not.toHaveBeenCalled();
        });

        it("should allow deleting a combo regardless of references", async () => {
            itemRepo.getItemForRestaurant.mockResolvedValue(
                makeItem({
                    type: "combo",
                    comboComponents: [{ itemId: componentId, quantity: 1 }, { itemId, quantity: 1 }],
                })
            );
            itemRepo.countCombosReferencing.mockResolvedValue(5);
            itemRepo.deleteItem.mockResolvedValue(makeItem({ type: "combo" }));

            await service.deleteItem(restaurant, itemId.toString());

            expect(itemRepo.deleteItem).toHaveBeenCalledWith({ _id: itemId, restaurantId });
        });

        it("should report items that vanish before the delete completes", async () => {
            itemRepo.getItemForRestaurant.mockResolvedValue(makeItem());
            itemRepo.deleteItem.mockResolvedValue(null);

            await expect(service.deleteItem(restaurant, itemId.toString())).rejects.toMatchObject({
                status: 404,
                message: "Menu item not found",
            });
        });

        it("should report items outside the restaurant", async () => {
            itemRepo.getItemForRestaurant.mockResolvedValue(null);

            await expect(service.deleteItem(restaurant, itemId.toString())).rejects.toMatchObject({
                status: 404,
                message: "Menu item not found",
            });

            expect(itemRepo.deleteItem).not.toHaveBeenCalled();
        });

        it("should delete the item image from public storage", async () => {
            const imageUrl =
                "https://media.example.test/assets/restaurants/r-1/menu-items/item.png";
            itemRepo.getItemForRestaurant.mockResolvedValue(makeItem({ imageUrl }));
            itemRepo.deleteItem.mockResolvedValue(makeItem({ imageUrl }));
            await service.deleteItem(restaurant, itemId.toString());

            expect(publicStorage.removePublicImages).toHaveBeenCalledWith([
                imageUrl,
            ]);
        });
    });

    describe("createItemImageUploadUrl", () => {
        it("should presign menu item image uploads under the restaurant prefix", async () => {
            publicStorage.createImageUploadUrl.mockResolvedValue({
                url: "https://upload.example.test/signed",
                publicUrl: "https://media.example.test/restaurants/r-1/menu-items/item.webp",
            });

            const result = await service.createItemImageUploadUrl(restaurant, {
                contentType: "image/webp",
                sizeBytes: 4096,
            });

            expect(publicStorage.createImageUploadUrl).toHaveBeenCalledWith({
                key: expect.stringMatching(
                    /^restaurants\/[0-9a-f]+\/menu-items\/[0-9a-f-]+\.webp$/
                ),
                contentType: "image/webp",
                sizeBytes: 4096,
            });
            expect(result.url).toBe("https://upload.example.test/signed");
        });
    });
});
