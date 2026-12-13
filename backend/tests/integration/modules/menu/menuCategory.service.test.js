const mongoose = require("mongoose");

const service = require("../../../../src/modules/menu/menuCategory.service");
const categoryRepo = require("../../../../src/modules/menu/menuCategory.repository");
const itemRepo = require("../../../../src/modules/menu/menuItem.repository");
const restaurantService = require("../../../../src/modules/restaurant/restaurant.service");

jest.mock("../../../../src/modules/menu/menuCategory.repository", () => ({
    createCategory: jest.fn(),
    getCategoryById: jest.fn(),
    getCategoryForRestaurant: jest.fn(),
    listActiveCategories: jest.fn(),
    listCategories: jest.fn(),
    updateCategory: jest.fn(),
    deleteCategory: jest.fn(),
}));
jest.mock("../../../../src/modules/menu/menuItem.repository", () => ({
    countItemsForCategory: jest.fn(),
}));
jest.mock("../../../../src/modules/restaurant/restaurant.service", () => ({
    getPublicRestaurant: jest.fn(),
}));

describe("Menu Category Service", () => {
    const restaurantId = new mongoose.Types.ObjectId();
    const categoryId = new mongoose.Types.ObjectId();

    const restaurant = { _id: restaurantId, ownerId: new mongoose.Types.ObjectId() };
    const categoryData = { name: "Grills", description: "Charcoal plates", sortOrder: 2 };

    const makeCategory = (overrides = {}) => ({
        _id: categoryId,
        restaurantId,
        name: "Grills",
        description: "Charcoal plates",
        sortOrder: 2,
        isActive: true,
        createdAt: new Date("2026-01-01T00:00:00.000Z"),
        updatedAt: new Date("2026-01-01T00:00:00.000Z"),
        ...overrides,
    });

    beforeEach(() => {
        jest.clearAllMocks();
        restaurantService.getPublicRestaurant.mockResolvedValue({
            _id: restaurantId,
            name: "Nubaria Grill",
        });
        categoryRepo.createCategory.mockImplementation(async data => ({ _id: categoryId, ...data }));
        categoryRepo.updateCategory.mockResolvedValue(makeCategory());
        itemRepo.countItemsForCategory.mockResolvedValue(0);
    });

    describe("createCategory", () => {
        it("should create a category scoped to the verified restaurant", async () => {
            const category = await service.createCategory(restaurant, categoryData);

            expect(categoryRepo.createCategory).toHaveBeenCalledWith({
                restaurantId,
                ...categoryData,
            });
            expect(category.name).toBe("Grills");
        });

        it("should reject duplicate category names within the restaurant", async () => {
            categoryRepo.createCategory.mockRejectedValue({ code: 11000 });

            await expect(service.createCategory(restaurant, categoryData)).rejects.toMatchObject({
                status: 409,
                message: "Category name already exists for this restaurant",
            });
        });

        it("should pass through unexpected storage failures", async () => {
            const failure = new Error("database unavailable");
            categoryRepo.createCategory.mockRejectedValue(failure);

            await expect(service.createCategory(restaurant, categoryData)).rejects.toBe(failure);
        });
    });

    describe("listPublicCategories", () => {
        it("should reuse the public restaurant gate for hidden restaurants", async () => {
            restaurantService.getPublicRestaurant.mockRejectedValue(
                new (require("../../../../src/core/utils/AppError"))(404, "Restaurant not found")
            );

            await expect(service.listPublicCategories(restaurantId.toString())).rejects.toMatchObject({
                status: 404,
                message: "Restaurant not found",
            });

            expect(categoryRepo.listActiveCategories).not.toHaveBeenCalled();
        });

        it("should list only active categories and expose public fields", async () => {
            categoryRepo.listActiveCategories.mockResolvedValue([
                makeCategory({ isActive: false }),
            ]);

            const [category] = await service.listPublicCategories(restaurantId.toString());

            expect(categoryRepo.listActiveCategories).toHaveBeenCalledWith(
                restaurantId.toString()
            );
            expect(category).toEqual({
                _id: categoryId,
                name: "Grills",
                description: "Charcoal plates",
                sortOrder: 2,
            });
        });
    });

    describe("listCategoriesForManagement", () => {
        it("should list every category of the verified restaurant", async () => {
            categoryRepo.listCategories.mockResolvedValue([
                makeCategory({ isActive: false }),
                makeCategory({ name: "Drinks" }),
            ]);

            const categories = await service.listCategoriesForManagement(restaurant);

            expect(categoryRepo.listCategories).toHaveBeenCalledWith(restaurantId);
            expect(categories).toHaveLength(2);
            expect(categories[0].isActive).toBe(false);
        });
    });

    describe("updateCategory", () => {
        it("should update through a filter scoped to the verified restaurant", async () => {
            const category = await service.updateCategory(restaurant, categoryId.toString(), {
                name: "Charcoal Grills",
                isActive: false,
            });

            expect(categoryRepo.updateCategory).toHaveBeenCalledWith(
                { _id: categoryId.toString(), restaurantId },
                { $set: { name: "Charcoal Grills", isActive: false } }
            );
            expect(category.name).toBe("Grills");
        });

        it("should strip protected and unknown fields", async () => {
            await service.updateCategory(restaurant, categoryId, {
                name: "Charcoal Grills",
                restaurantId: new mongoose.Types.ObjectId(),
                _id: new mongoose.Types.ObjectId(),
            });

            expect(categoryRepo.updateCategory).toHaveBeenCalledWith(
                { _id: categoryId, restaurantId },
                { $set: { name: "Charcoal Grills" } }
            );
        });

        it("should report a category outside the restaurant", async () => {
            categoryRepo.updateCategory.mockResolvedValue(null);
            categoryRepo.getCategoryById.mockResolvedValue(null);

            await expect(
                service.updateCategory(restaurant, categoryId, { name: "Charcoal Grills" })
            ).rejects.toMatchObject({ status: 404, message: "Category not found" });
        });

        it("should reject duplicate names as a conflict", async () => {
            categoryRepo.updateCategory.mockRejectedValue({ code: 11000 });

            await expect(
                service.updateCategory(restaurant, categoryId, { name: "Drinks" })
            ).rejects.toMatchObject({
                status: 409,
                message: "Category name already exists for this restaurant",
            });
        });

        it("should reject malformed category ids", async () => {
            await expect(
                service.updateCategory(restaurant, "not-an-id", { name: "Charcoal Grills" })
            ).rejects.toMatchObject({ status: 400, message: "Invalid category id" });

            expect(categoryRepo.updateCategory).not.toHaveBeenCalled();
        });

        it("should reject category updates without any updatable field", async () => {
            await expect(
                service.updateCategory(restaurant, categoryId, {
                    restaurantId: new mongoose.Types.ObjectId(),
                })
            ).rejects.toMatchObject({
                status: 400,
                message: "No valid fields provided for update",
            });

            expect(categoryRepo.updateCategory).not.toHaveBeenCalled();
        });
    });

    describe("deleteCategory", () => {
        it("should delete an empty category through a scoped filter", async () => {
            categoryRepo.getCategoryForRestaurant.mockResolvedValue(makeCategory());
            categoryRepo.deleteCategory.mockResolvedValue(makeCategory());

            await service.deleteCategory(restaurant, categoryId.toString());

            expect(categoryRepo.deleteCategory).toHaveBeenCalledWith({
                _id: categoryId,
                restaurantId,
            });
        });

        it("should refuse to delete a category that still has items", async () => {
            categoryRepo.getCategoryForRestaurant.mockResolvedValue(makeCategory());
            itemRepo.countItemsForCategory.mockResolvedValue(3);

            await expect(
                service.deleteCategory(restaurant, categoryId.toString())
            ).rejects.toMatchObject({
                status: 409,
                message: "Remove the category's items before deleting it",
            });

            expect(categoryRepo.deleteCategory).not.toHaveBeenCalled();
        });

        it("should report a category outside the restaurant", async () => {
            categoryRepo.getCategoryForRestaurant.mockResolvedValue(null);

            await expect(
                service.deleteCategory(restaurant, categoryId.toString())
            ).rejects.toMatchObject({ status: 404, message: "Category not found" });

            expect(categoryRepo.deleteCategory).not.toHaveBeenCalled();
        });

        it("should reject malformed category ids", async () => {
            await expect(service.deleteCategory(restaurant, "not-an-id")).rejects.toMatchObject({
                status: 400,
            });

            expect(categoryRepo.getCategoryForRestaurant).not.toHaveBeenCalled();
        });

        it("should report categories that vanish after the item count check", async () => {
            categoryRepo.getCategoryForRestaurant.mockResolvedValue(makeCategory());
            itemRepo.countItemsForCategory.mockResolvedValue(0);
            categoryRepo.deleteCategory.mockResolvedValue(null);

            await expect(
                service.deleteCategory(restaurant, categoryId.toString())
            ).rejects.toMatchObject({ status: 404, message: "Category not found" });
        });
    });
});
