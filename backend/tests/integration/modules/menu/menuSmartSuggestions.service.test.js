const mongoose = require("mongoose");

const service = require("../../../../src/modules/menu/menuItem.service");
const itemRepo = require("../../../../src/modules/menu/menuItem.repository");
const categoryRepo = require("../../../../src/modules/menu/menuCategory.repository");
const restaurantService = require("../../../../src/modules/restaurant/restaurant.service");
const offerRepo = require("../../../../src/modules/offer/offer.repository");
const AppError = require("../../../../src/core/utils/AppError");

jest.mock("../../../../src/modules/menu/menuItem.repository", () => ({
    listAvailableItems: jest.fn(),
    getItemsByIds: jest.fn(),
}));
jest.mock("../../../../src/modules/menu/menuCategory.repository", () => ({
    listActiveCategories: jest.fn(),
    getCategoryForRestaurant: jest.fn(),
}));
jest.mock("../../../../src/modules/restaurant/restaurant.service", () => ({
    getPublicRestaurant: jest.fn(),
}));
jest.mock("../../../../src/modules/offer/offer.repository", () => ({
    listActiveOffers: jest.fn(),
}));

describe("Smart Meal Suggestions", () => {
    const restaurantId = new mongoose.Types.ObjectId();
    const categoryId = new mongoose.Types.ObjectId();
    const idA = "64b000000000000000000201";
    const idB = "64b000000000000000000202";
    const idC = "64b000000000000000000203";
    const idD = "64b000000000000000000204";

    const activeCategory = {
        _id: categoryId,
        restaurantId,
        name: "Grills",
        isActive: true,
    };

    const makeItem = (id, name, price, overrides = {}) => ({
        _id: id,
        restaurantId,
        categoryId,
        type: "regular",
        name,
        description: null,
        price,
        isAvailable: true,
        prepTimeMinutes: null,
        ...overrides,
    });

    const makeOffer = (overrides = {}) => ({
        _id: new mongoose.Types.ObjectId(),
        restaurantId,
        title: "Promo",
        description: null,
        targetType: "restaurant",
        itemId: null,
        categoryId: null,
        discountType: "percentage",
        discountValue: 10,
        startsAt: null,
        endsAt: null,
        priority: 0,
        isActive: true,
        createdAt: new Date("2026-05-01T10:00:00.000Z"),
        ...overrides,
    });

    const suggestionKey = suggestion =>
        `${suggestion.type}:${suggestion.items
            .map(item => item._id.toString())
            .sort()
            .join(",")}`;

    beforeEach(() => {
        jest.clearAllMocks();
        restaurantService.getPublicRestaurant.mockResolvedValue({
            _id: restaurantId,
            name: "Nubaria Grill",
        });
        categoryRepo.listActiveCategories.mockResolvedValue([activeCategory]);
        categoryRepo.getCategoryForRestaurant.mockResolvedValue(activeCategory);
        itemRepo.listAvailableItems.mockResolvedValue([]);
        offerRepo.listActiveOffers.mockResolvedValue([]);
    });

    it("should gate on public restaurant status before reading the menu", async () => {
        restaurantService.getPublicRestaurant.mockRejectedValue(
            new AppError(404, "Restaurant not found")
        );

        await expect(
            service.getSmartSuggestions(restaurantId.toString(), { budget: "20" })
        ).rejects.toMatchObject({ status: 404, message: "Restaurant not found" });

        expect(itemRepo.listAvailableItems).not.toHaveBeenCalled();
        expect(offerRepo.listActiveOffers).not.toHaveBeenCalled();
    });

    it("should reject invalid query parameters before reading the menu", async () => {
        for (const query of [
            {},
            { budget: "0" },
            { budget: "abc" },
            { budget: "10", maxPrepMinutes: "0" },
            { budget: "10", limit: "51" },
            { budget: "10", categoryId: "bad-id" },
            { budget: "10", unknown: "value" },
        ]) {
            await expect(
                service.getSmartSuggestions(restaurantId.toString(), query)
            ).rejects.toMatchObject({
                status: 400,
                message: "Invalid smart suggestion filters",
            });
        }

        expect(itemRepo.listAvailableItems).not.toHaveBeenCalled();
    });

    it("should include only items whose discounted price fits the budget", async () => {
        itemRepo.listAvailableItems.mockResolvedValue([
            makeItem(idA, "Alpha", 12),
            makeItem(idB, "Bravo", 12),
        ]);
        offerRepo.listActiveOffers.mockResolvedValue([
            makeOffer({
                targetType: "item",
                itemId: idA,
                discountType: "percentage",
                discountValue: 50,
            }),
        ]);

        const result = await service.getSmartSuggestions(restaurantId.toString(), {
            budget: "10",
        });

        expect(offerRepo.listActiveOffers).toHaveBeenCalledWith(
            restaurantId.toString(),
            expect.any(Date)
        );
        expect(result.suggestions).toHaveLength(1);
        const [suggestion] = result.suggestions;
        expect(suggestion.type).toBe("single");
        expect(suggestion.items[0]._id.toString()).toBe(idA);
        expect(suggestion.items[0].originalPrice).toBe(12);
        expect(suggestion.items[0].discountAmount).toBe(6);
        expect(suggestion.items[0].finalPrice).toBe(6);
        expect(suggestion.items[0].offer).not.toBeNull();
        expect(suggestion.finalPrice).toBe(6);
    });

    it("should filter items and pairs by prep time", async () => {
        itemRepo.listAvailableItems.mockResolvedValue([
            makeItem(idA, "Alpha", 5, { prepTimeMinutes: 30 }),
            makeItem(idB, "Bravo", 5, { prepTimeMinutes: 10 }),
            makeItem(idC, "Charlie", 5, { prepTimeMinutes: null }),
        ]);

        const result = await service.getSmartSuggestions(restaurantId.toString(), {
            budget: "100",
            maxPrepMinutes: "20",
        });

        const keys = result.suggestions.map(suggestionKey);
        expect(keys).not.toContain(`single:${idA}`);
        expect(keys).toContain(`single:${idB}`);
        expect(keys).toContain(`single:${idC}`);
        expect(keys).toContain(`pair:${[idB, idC].sort().join(",")}`);
        expect(result.suggestions).toHaveLength(3);
        expect(result.maxPrepMinutes).toBe(20);
    });

    it("should build distinct single and pair suggestions and drop duplicate pairs", async () => {
        itemRepo.listAvailableItems.mockResolvedValue([
            makeItem(idA, "Alpha", 4),
            makeItem(idB, "Bravo", 5),
            makeItem(idC, "Charlie", 6),
        ]);

        const result = await service.getSmartSuggestions(restaurantId.toString(), {
            budget: "10",
        });

        const keys = result.suggestions.map(suggestionKey);
        expect(new Set(keys).size).toBe(keys.length);
        expect(keys.filter(key => key.startsWith("pair:"))).toHaveLength(2);
        expect(keys).toContain(`pair:${[idA, idB].sort().join(",")}`);
        expect(keys).toContain(`pair:${[idA, idC].sort().join(",")}`);
        expect(keys).not.toContain(`pair:${[idB, idC].sort().join(",")}`);
    });

    it("should rank pairs first by budget fit and include item totals", async () => {
        itemRepo.listAvailableItems.mockResolvedValue([
            makeItem(idA, "Alpha", 4),
            makeItem(idB, "Bravo", 5),
            makeItem(idC, "Charlie", 6),
        ]);

        const result = await service.getSmartSuggestions(restaurantId.toString(), {
            budget: "10",
        });

        const [first, second, third] = result.suggestions;
        expect(first.type).toBe("pair");
        expect(first.finalPrice).toBe(10);
        expect(first.discountAmount).toBe(0);
        expect(first.items).toHaveLength(2);
        expect(second.type).toBe("pair");
        expect(second.finalPrice).toBe(9);
        expect(third.type).toBe("single");
        expect(third.finalPrice).toBe(6);
    });

    it("should rank higher savings above a higher final price", async () => {
        itemRepo.listAvailableItems.mockResolvedValue([
            makeItem(idA, "Alpha", 50),
            makeItem(idB, "Bravo", 40),
        ]);
        offerRepo.listActiveOffers.mockResolvedValue([
            makeOffer({
                targetType: "item",
                itemId: idA,
                discountType: "fixed",
                discountValue: 20,
            }),
        ]);

        const result = await service.getSmartSuggestions(restaurantId.toString(), {
            budget: "40",
        });

        expect(result.suggestions[0].items[0]._id.toString()).toBe(idA);
        expect(result.suggestions[0].discountAmount).toBe(20);
        expect(result.suggestions[0].finalPrice).toBe(30);
        expect(result.suggestions[1].items[0]._id.toString()).toBe(idB);
    });

    it("should break ties deterministically by item id", async () => {
        itemRepo.listAvailableItems.mockResolvedValue([
            makeItem(idB, "Same", 5),
            makeItem(idA, "Same", 5),
        ]);

        const firstRun = await service.getSmartSuggestions(restaurantId.toString(), {
            budget: "6",
        });
        const secondRun = await service.getSmartSuggestions(restaurantId.toString(), {
            budget: "6",
        });

        expect(firstRun).toEqual(secondRun);
        expect(firstRun.suggestions).toHaveLength(2);
        expect(firstRun.suggestions[0].items[0]._id.toString()).toBe(idA);
        expect(firstRun.suggestions[1].items[0]._id.toString()).toBe(idB);
    });

    it("should respect the suggestion limit", async () => {
        itemRepo.listAvailableItems.mockResolvedValue([
            makeItem(idA, "Alpha", 1),
            makeItem(idB, "Bravo", 1),
            makeItem(idC, "Charlie", 1),
            makeItem(idD, "Delta", 1),
        ]);

        const result = await service.getSmartSuggestions(restaurantId.toString(), {
            budget: "100",
            limit: "2",
        });

        expect(result.suggestions).toHaveLength(2);
    });

    it("should scope a category filter to active categories", async () => {
        itemRepo.listAvailableItems.mockResolvedValue([makeItem(idA, "Alpha", 4)]);

        const result = await service.getSmartSuggestions(restaurantId.toString(), {
            budget: "10",
            categoryId: categoryId.toString(),
        });

        expect(categoryRepo.getCategoryForRestaurant).toHaveBeenCalledWith(
            restaurantId.toString(),
            categoryId.toString()
        );
        expect(categoryRepo.listActiveCategories).not.toHaveBeenCalled();
        expect(itemRepo.listAvailableItems).toHaveBeenCalledWith(
            restaurantId.toString(),
            [categoryId.toString()]
        );
        expect(result.categoryId).toBe(categoryId.toString());
    });

    it("should hide inactive or foreign category filters uniformly", async () => {
        categoryRepo.getCategoryForRestaurant.mockResolvedValue({
            ...activeCategory,
            isActive: false,
        });

        await expect(
            service.getSmartSuggestions(restaurantId.toString(), {
                budget: "10",
                categoryId: categoryId.toString(),
            })
        ).rejects.toMatchObject({ status: 404, message: "Category not found" });

        categoryRepo.getCategoryForRestaurant.mockResolvedValue(null);

        await expect(
            service.getSmartSuggestions(restaurantId.toString(), {
                budget: "10",
                categoryId: categoryId.toString(),
            })
        ).rejects.toMatchObject({ status: 404, message: "Category not found" });

        expect(itemRepo.listAvailableItems).not.toHaveBeenCalled();
    });

    it("should return an empty suggestion list when there is no active menu", async () => {
        categoryRepo.listActiveCategories.mockResolvedValue([]);

        const result = await service.getSmartSuggestions(restaurantId.toString(), {
            budget: "10",
        });

        expect(result).toEqual({
            budget: 10,
            maxPrepMinutes: null,
            categoryId: null,
            suggestions: [],
        });
        expect(itemRepo.listAvailableItems).not.toHaveBeenCalled();
    });

    it("should ignore items priced above the budget and skip offers", async () => {
        itemRepo.listAvailableItems.mockResolvedValue([
            makeItem(idA, "Alpha", 30),
            makeItem(idB, "Bravo", 40),
        ]);

        const result = await service.getSmartSuggestions(restaurantId.toString(), {
            budget: "10",
        });

        expect(result.suggestions).toEqual([]);
    });
});
