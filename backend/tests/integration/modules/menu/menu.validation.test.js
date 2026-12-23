const {
    createCategorySchema,
    updateCategorySchema,
    createItemSchema,
    updateItemSchema,
    itemAvailabilitySchema,
    publicItemListQuerySchema,
    managedItemListQuerySchema,
    menuItemImageUploadSchema,
} = require("../../../../src/modules/menu/menu.validation");

describe("Menu Validation", () => {
    const categoryId = "64b000000000000000000001";
    const componentId = "64b000000000000000000002";

    describe("createCategorySchema", () => {
        it("should accept a category with defaults", () => {
            const result = createCategorySchema.safeParse({ name: "Grills" });

            expect(result.success).toBe(true);
            expect(result.data).toEqual({ name: "Grills", sortOrder: 0 });
        });

        it("should trim names and descriptions", () => {
            const result = createCategorySchema.safeParse({
                name: "  Grills  ",
                description: "  Charcoal plates  ",
            });

            expect(result.data.name).toBe("Grills");
            expect(result.data.description).toBe("Charcoal plates");
        });

        it("should coerce sort orders from strings", () => {
            const result = createCategorySchema.safeParse({ name: "Grills", sortOrder: "5" });

            expect(result.data.sortOrder).toBe(5);
        });

        it("should reject invalid names, descriptions, and sort orders", () => {
            for (const payload of [
                { name: "" },
                { name: "G" },
                { name: "G".repeat(101) },
                { name: "Grills", description: "" },
                { name: "Grills", description: "d".repeat(501) },
                { name: "Grills", sortOrder: -1 },
                { name: "Grills", sortOrder: 1001 },
                { name: "Grills", sortOrder: "1.5" },
                { name: "Grills", sortOrder: "abc" },
                { name: "Grills", isActive: true },
            ]) {
                expect(createCategorySchema.safeParse(payload).success).toBe(false);
            }
        });
    });

    describe("updateCategorySchema", () => {
        it("should accept any subset of updatable fields", () => {
            expect(updateCategorySchema.safeParse({ name: "Grills" }).success).toBe(true);
            expect(updateCategorySchema.safeParse({ isActive: false }).success).toBe(true);
            expect(
                updateCategorySchema.safeParse({ sortOrder: 2, description: "Plates" }).success
            ).toBe(true);
        });

        it("should reject an empty object and protected or unknown fields", () => {
            for (const payload of [
                {},
                { restaurantId: "64b000000000000000000003" },
                { isPublic: true },
                { isActive: "false" },
                { sortOrder: -2 },
            ]) {
                expect(updateCategorySchema.safeParse(payload).success).toBe(false);
            }
        });
    });

    describe("createItemSchema", () => {
        const regularItem = {
            type: "regular",
            categoryId,
            name: "Burger",
            price: 25.5,
        };
        const comboItem = {
            type: "combo",
            categoryId,
            name: "Family Meal",
            price: 60,
            comboComponents: [
                { itemId: componentId },
                { itemId: "64b000000000000000000003", quantity: "2" },
            ],
        };

        it("should accept a regular item", () => {
            const result = createItemSchema.safeParse(regularItem);

            expect(result.success).toBe(true);
            expect(result.data).toEqual(regularItem);
        });

        it("should accept a combo item and coerce component quantities", () => {
            const result = createItemSchema.safeParse(comboItem);

            expect(result.success).toBe(true);
            expect(result.data.comboComponents[0].quantity).toBe(1);
            expect(result.data.comboComponents[1].quantity).toBe(2);
        });

        it("should accept and validate optional image URLs on create and update", () => {
            const imageUrl = "https://media.example.test/restaurants/r-1/menu-items/burger.png";

            expect(
                createItemSchema.safeParse({ ...regularItem, imageUrl }).data.imageUrl
            ).toBe(imageUrl);
            expect(createItemSchema.safeParse({ ...regularItem, imageUrl: null }).success).toBe(
                true
            );
            expect(updateItemSchema.safeParse({ imageUrl }).success).toBe(true);
            expect(updateItemSchema.safeParse({ imageUrl: null }).success).toBe(true);

            for (const invalidUrl of ["not-a-url", "javascript:alert(1)", "ftp://x.test/a.png"]) {
                expect(
                    createItemSchema.safeParse({ ...regularItem, imageUrl: invalidUrl }).success
                ).toBe(false);
                expect(updateItemSchema.safeParse({ imageUrl: invalidUrl }).success).toBe(
                    false
                );
            }
        });

        it("should coerce prep times from strings", () => {
            const result = createItemSchema.safeParse({ ...regularItem, prepTimeMinutes: "15" });

            expect(result.data.prepTimeMinutes).toBe(15);
        });

        it("should reject combos without at least two components", () => {
            for (const comboComponents of [undefined, [], [{ itemId: componentId }]]) {
                expect(
                    createItemSchema.safeParse({ ...comboItem, comboComponents }).success
                ).toBe(false);
            }
        });

        it("should reject combos with more than twenty components", () => {
            const comboComponents = Array.from({ length: 21 }, (_, index) => ({
                itemId: `64b0000000000000000000${index.toString().padStart(2, "0")}`,
            }));

            expect(createItemSchema.safeParse({ ...comboItem, comboComponents }).success).toBe(false);
        });

        it("should reject components on regular items", () => {
            expect(
                createItemSchema.safeParse({
                    ...regularItem,
                    comboComponents: [{ itemId: componentId }, { itemId: "64b000000000000000000003" }],
                }).success
            ).toBe(false);
        });

        it("should reject missing, unknown, or non-discriminated types", () => {
            for (const payload of [
                { ...regularItem, type: undefined },
                { ...regularItem, type: "special" },
                { categoryId, name: "Burger", price: 5 },
            ]) {
                expect(createItemSchema.safeParse(payload).success).toBe(false);
            }
        });

        it("should reject non-positive or non-numeric prices", () => {
            for (const price of [0, -5, "25.5", null]) {
                expect(createItemSchema.safeParse({ ...regularItem, price }).success).toBe(false);
            }
        });

        it("should reject out-of-range prep times and component quantities", () => {
            for (const payload of [
                { ...regularItem, prepTimeMinutes: 0 },
                { ...regularItem, prepTimeMinutes: 241 },
                { ...regularItem, prepTimeMinutes: "15.5" },
            ]) {
                expect(createItemSchema.safeParse(payload).success).toBe(false);
            }

            for (const quantity of [0, 11]) {
                expect(
                    createItemSchema.safeParse({
                        ...comboItem,
                        comboComponents: [{ itemId: componentId }, { itemId: "64b000000000000000000003", quantity }],
                    }).success
                ).toBe(false);
            }
        });

        it("should reject availability and other protected or unknown fields", () => {
            for (const payload of [
                { ...regularItem, isAvailable: false },
                { ...regularItem, restaurantId: "64b000000000000000000004" },
                { ...comboItem, isActive: true },
            ]) {
                expect(createItemSchema.safeParse(payload).success).toBe(false);
            }
        });

        it("should reject duplicate component references", () => {
            expect(
                createItemSchema.safeParse({
                    ...comboItem,
                    comboComponents: [{ itemId: componentId }, { itemId: componentId }],
                }).success
            ).toBe(false);
        });
    });

    describe("updateItemSchema", () => {
        it("should accept subsets of updatable fields", () => {
            expect(updateItemSchema.safeParse({ name: "Double Burger" }).success).toBe(true);
            expect(updateItemSchema.safeParse({ price: 30 }).success).toBe(true);
            expect(
                updateItemSchema.safeParse({
                    comboComponents: [{ itemId: componentId }, { itemId: "64b000000000000000000003" }],
                }).success
            ).toBe(true);
        });

        it("should reject an empty object and protected or unknown fields", () => {
            for (const payload of [
                {},
                { type: "combo" },
                { categoryId: "64b000000000000000000005" },
                { restaurantId: "64b000000000000000000005" },
                { isAvailable: false },
                { comboComponents: [{ itemId: componentId }] },
            ]) {
                expect(updateItemSchema.safeParse(payload).success).toBe(false);
            }
        });

        it("should reject duplicate component references", () => {
            expect(
                updateItemSchema.safeParse({
                    comboComponents: [{ itemId: componentId }, { itemId: componentId }],
                }).success
            ).toBe(false);
        });
    });

    describe("menuItemImageUploadSchema", () => {
        it("should accept supported image types within the size limit", () => {
            for (const contentType of ["image/jpeg", "image/png", "image/webp"]) {
                expect(
                    menuItemImageUploadSchema.safeParse({ contentType, sizeBytes: 1024 })
                        .success
                ).toBe(true);
            }
        });

        it("should reject unsupported types, sizes, and extra fields", () => {
            for (const payload of [
                { contentType: "image/gif", sizeBytes: 1024 },
                { contentType: "image/png", sizeBytes: 0 },
                { contentType: "image/png", sizeBytes: 5 * 1024 * 1024 + 1 },
                { contentType: "image/png", sizeBytes: 1024, itemId: "64b000000000000000000001" },
            ]) {
                expect(menuItemImageUploadSchema.safeParse(payload).success).toBe(false);
            }
        });
    });

    describe("itemAvailabilitySchema", () => {
        it("should accept a boolean availability flag", () => {
            expect(itemAvailabilitySchema.safeParse({ isAvailable: true }).success).toBe(true);
            expect(itemAvailabilitySchema.safeParse({ isAvailable: false }).success).toBe(true);
        });

        it("should reject missing, string, and extra values", () => {
            for (const payload of [{}, { isAvailable: "true" }, { isAvailable: null },
                { isAvailable: true, type: "regular" }]) {
                expect(itemAvailabilitySchema.safeParse(payload).success).toBe(false);
            }
        });
    });

    describe("publicItemListQuerySchema", () => {
        it("should accept an optional category filter", () => {
            expect(publicItemListQuerySchema.safeParse({}).success).toBe(true);
            expect(publicItemListQuerySchema.safeParse({ categoryId }).success).toBe(true);
        });

        it("should reject unknown or protected filters", () => {
            for (const query of [
                { isAvailable: "false" },
                { type: "regular" },
                { restaurantId: "64b000000000000000000006" },
            ]) {
                expect(publicItemListQuerySchema.safeParse(query).success).toBe(false);
            }
        });
    });

    describe("managedItemListQuerySchema", () => {
        it("should accept optional category and type filters", () => {
            expect(managedItemListQuerySchema.safeParse({}).success).toBe(true);
            expect(managedItemListQuerySchema.safeParse({ categoryId }).success).toBe(true);
            expect(managedItemListQuerySchema.safeParse({ type: "combo" }).success).toBe(true);
        });

        it("should reject unknown types and filters", () => {
            for (const query of [
                { type: "special" },
                { isAvailable: "false" },
                { restaurantId: "64b000000000000000000006" },
            ]) {
                expect(managedItemListQuerySchema.safeParse(query).success).toBe(false);
            }
        });
    });
});
