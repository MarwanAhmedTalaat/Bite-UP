const mongoose = require("mongoose");

const MenuItem = require("../../../../src/modules/menu/menuItem.model");

describe("Menu Item model", () => {
    const references = () => ({
        restaurantId: new mongoose.Types.ObjectId(),
        categoryId: new mongoose.Types.ObjectId(),
    });

    const component = () => ({
        itemId: new mongoose.Types.ObjectId(),
        quantity: 1,
    });

    const regularItem = () => ({
        ...references(),
        type: "regular",
        name: "Burger",
        price: 25.5,
    });

    it("should default regular items to available without components", async () => {
        const item = new MenuItem(regularItem());

        await expect(item.validate()).resolves.toBeUndefined();
        expect(item.isAvailable).toBe(true);
        expect(item.comboComponents).toEqual([]);
        expect(item.description).toBeNull();
        expect(item.prepTimeMinutes).toBeNull();
    });

    it("should reject items without references, type, name, or price", async () => {
        const base = regularItem();

        await expect(new MenuItem({}).validate()).rejects.toThrow();
        for (const field of ["restaurantId", "categoryId", "type", "name", "price"]) {
            const missing = { ...base };
            delete missing[field];
            await expect(new MenuItem(missing).validate()).rejects.toThrow();
        }
    });

    it("should reject unsupported types and invalid prices", async () => {
        for (const payload of [
            { ...baseWith({ type: "special" }) },
            { ...baseWith({ price: 0 }) },
            { ...baseWith({ price: -5 }) },
            { ...baseWith({ price: 100001 }) },
        ]) {
            await expect(new MenuItem(payload).validate()).rejects.toThrow();
        }
    });

    it("should reject out-of-range names and prep times", async () => {
        for (const payload of [
            { ...baseWith({ name: "B" }) },
            { ...baseWith({ name: "B".repeat(101) }) },
            { ...baseWith({ prepTimeMinutes: 0 }) },
            { ...baseWith({ prepTimeMinutes: 241 }) },
        ]) {
            await expect(new MenuItem(payload).validate()).rejects.toThrow();
        }
    });

    it("should accept valid prep times and optional descriptions", async () => {
        const item = new MenuItem({
            ...regularItem(),
            prepTimeMinutes: 15,
            description: "Beef burger with cheese",
        });

        await expect(item.validate()).resolves.toBeUndefined();
        expect(item.prepTimeMinutes).toBe(15);
    });

    it("should require combos to carry two to twenty components", async () => {
        for (const components of [[], [component()]]) {
            await expect(
                new MenuItem({
                    ...references(),
                    type: "combo",
                    name: "Family Meal",
                    price: 60,
                    comboComponents: components,
                }).validate()
            ).rejects.toThrow();
        }

        const combo = new MenuItem({
            ...references(),
            type: "combo",
            name: "Family Meal",
            price: 60,
            comboComponents: [component(), component()],
        });

        await expect(combo.validate()).resolves.toBeUndefined();
    });

    it("should forbid components on regular items", async () => {
        const item = new MenuItem({
            ...regularItem(),
            comboComponents: [component(), component()],
        });

        await expect(item.validate()).rejects.toThrow();
    });

    const runUpdateValidators = async update => {
        const query = MenuItem.findOneAndUpdate(
            { _id: new mongoose.Types.ObjectId(), restaurantId: new mongoose.Types.ObjectId() },
            update,
            { runValidators: true }
        );

        return query.validate(query._castUpdate(query.getUpdate()), {}, false);
    };

    it("should still validate component structure on updates that have no document context", async () => {
        await expect(
            runUpdateValidators({ $set: { comboComponents: [component(), component()] } })
        ).resolves.toBeUndefined();

        const sharedItemId = new mongoose.Types.ObjectId();
        for (const comboComponents of [
            [component()],
            [component(), component(), ...Array.from({ length: 19 }, component)],
            [{ itemId: sharedItemId, quantity: 1 }, { itemId: sharedItemId, quantity: 2 }],
        ]) {
            await expect(runUpdateValidators({ $set: { comboComponents } })).rejects.toThrow();
        }
    });

    it("should treat absent component arrays as empty for both item types", () => {
        const [{ validator }] = MenuItem.schema.path("comboComponents").validators;
        const comboDoc = new MenuItem({
            ...references(),
            type: "combo",
            name: "Family Meal",
            price: 60,
            comboComponents: [component(), component()],
        });
        const regularDoc = new MenuItem(regularItem());

        expect(validator.call(comboDoc, undefined)).toBe(false);
        expect(validator.call(regularDoc, undefined)).toBe(true);
    });

    it("should reject duplicate component references and out-of-range quantities", async () => {
        const sharedItemId = new mongoose.Types.ObjectId();
        await expect(
            new MenuItem({
                ...references(),
                type: "combo",
                name: "Family Meal",
                price: 60,
                comboComponents: [
                    { itemId: sharedItemId, quantity: 1 },
                    { itemId: sharedItemId, quantity: 2 },
                ],
            }).validate()
        ).rejects.toThrow();

        for (const quantity of [0, 11]) {
            await expect(
                new MenuItem({
                    ...references(),
                    type: "combo",
                    name: "Family Meal",
                    price: 60,
                    comboComponents: [component(), { itemId: new mongoose.Types.ObjectId(), quantity }],
                }).validate()
            ).rejects.toThrow();
        }
    });

    it("should throw on fields outside the item shape", () => {
        expect(() =>
            new MenuItem({ ...regularItem(), ownerId: new mongoose.Types.ObjectId() })
        ).toThrow();
    });

    it("should store component references without their own ids", () => {
        const combo = new MenuItem({
            ...references(),
            type: "combo",
            name: "Family Meal",
            price: 60,
            comboComponents: [component(), component()],
        });

        expect(combo.comboComponents[0]._id).toBeUndefined();
    });

    it("should define the public listing and combo component indexes", () => {
        const indexes = MenuItem.schema.indexes();

        expect(indexes).toEqual(
            expect.arrayContaining([
                expect.arrayContaining([
                    { restaurantId: 1, categoryId: 1, isAvailable: 1, name: 1 },
                    expect.any(Object),
                ]),
                expect.arrayContaining([
                    { restaurantId: 1, "comboComponents.itemId": 1 },
                    expect.any(Object),
                ]),
            ])
        );
    });

    function baseWith(overrides) {
        return { ...regularItem(), ...overrides };
    }
});
