const mongoose = require("mongoose");

const MenuCategory = require("../../../../src/modules/menu/menuCategory.model");

describe("Menu Category model", () => {
    const validCategory = () => ({
        restaurantId: new mongoose.Types.ObjectId(),
        name: "Grills",
    });

    it("should activate categories with a zero sort order by default", async () => {
        const category = new MenuCategory(validCategory());

        await expect(category.validate()).resolves.toBeUndefined();
        expect(category.isActive).toBe(true);
        expect(category.sortOrder).toBe(0);
        expect(category.description).toBeNull();
    });

    it("should require the restaurant reference and a valid name", async () => {
        for (const name of ["", "G", "G".repeat(101), undefined]) {
            await expect(
                new MenuCategory({ ...validCategory(), name }).validate()
            ).rejects.toThrow();
        }
        await expect(new MenuCategory({ name: "Grills" }).validate()).rejects.toThrow();
    });

    it("should reject out-of-range sort orders", async () => {
        for (const sortOrder of [-1, 1001]) {
            await expect(
                new MenuCategory({ ...validCategory(), sortOrder }).validate()
            ).rejects.toThrow();
        }
    });

    it("should throw on fields outside the category shape", () => {
        expect(() =>
            new MenuCategory({ ...validCategory(), isPublic: true })
        ).toThrow();
    });

    it("should accept optional descriptions and custom sort orders", async () => {
        const category = new MenuCategory({
            ...validCategory(),
            description: "Charcoal grilled plates",
            sortOrder: 5,
        });

        await expect(category.validate()).resolves.toBeUndefined();
        expect(category.sortOrder).toBe(5);
    });

    it("should define the unique per-restaurant name and public listing indexes", () => {
        const indexes = MenuCategory.schema.indexes();

        expect(indexes).toEqual(
            expect.arrayContaining([
                expect.arrayContaining([
                    { restaurantId: 1, name: 1 },
                    expect.objectContaining({ unique: true }),
                ]),
                expect.arrayContaining([
                    { restaurantId: 1, isActive: 1, sortOrder: 1, name: 1 },
                    expect.any(Object),
                ]),
            ])
        );
    });
});
