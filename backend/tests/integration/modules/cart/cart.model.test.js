const mongoose = require("mongoose");

const Cart = require("../../../../src/modules/cart/cart.model");

describe("Cart model", () => {
    const restaurantId = new mongoose.Types.ObjectId();
    const ownerId = new mongoose.Types.ObjectId();
    const participantId = new mongoose.Types.ObjectId();
    const itemId = new mongoose.Types.ObjectId();
    const offerId = new mongoose.Types.ObjectId();

    const baseCart = (overrides = {}) => ({
        restaurantId,
        ownerId,
        participants: [{ userId: ownerId }],
        ...overrides,
    });

    const baseItem = (overrides = {}) => ({
        itemId,
        participantId,
        name: "Beef Burger",
        quantity: 2,
        unitOriginalPriceCents: 1999,
        unitDiscountCents: 300,
        unitFinalPriceCents: 1699,
        offerId,
        offerTitle: "Weekend Deal",
        ...overrides,
    });

    it("should apply lifecycle defaults and empty collections", async () => {
        const cart = new Cart(baseCart());

        await expect(cart.validate()).resolves.toBeUndefined();
        expect(cart.status).toBe("active");
        expect(cart.shareToken).toBeNull();
        expect(cart.isGroup).toBe(false);
        expect(cart.lockedAt).toBeNull();
        expect(cart.items).toEqual([]);
    });

    it("should reject missing required fields and unknown statuses", async () => {
        await expect(new Cart({}).validate()).rejects.toThrow();

        for (const payload of [
            baseCart({ status: "pending" }),
            baseCart({ participants: [] }),
        ]) {
            await expect(new Cart(payload).validate()).rejects.toThrow();
        }
    });

    it("should reject duplicate participants in a group cart", async () => {
        const cart = new Cart(
            baseCart({
                participants: [{ userId: ownerId }, { userId: ownerId }],
            })
        );

        await expect(cart.validate()).rejects.toThrow();
    });

    it("should enforce item quantity and cent bounds", async () => {
        await expect(
            new Cart(baseCart({ items: [baseItem()] })).validate()
        ).resolves.toBeUndefined();

        for (const item of [
            baseItem({ quantity: 0 }),
            baseItem({ quantity: 100 }),
            baseItem({ quantity: 1.5 }),
            baseItem({ unitOriginalPriceCents: -1 }),
            baseItem({ unitFinalPriceCents: -1 }),
        ]) {
            await expect(
                new Cart(baseCart({ items: [item] })).validate()
            ).rejects.toThrow();
        }
    });

    it("should reject duplicate item lines for the same participant", async () => {
        const cart = new Cart(
            baseCart({
                items: [baseItem(), baseItem({ quantity: 1 })],
            })
        );

        await expect(cart.validate()).rejects.toThrow();
    });

    it("should accept the same item contributed by different participants", async () => {
        const cart = new Cart(
            baseCart({
                participants: [{ userId: ownerId }, { userId: participantId }],
                items: [baseItem({ participantId: ownerId }), baseItem()],
            })
        );

        await expect(cart.validate()).resolves.toBeUndefined();
    });

    it("should define access-pattern aligned indexes", () => {
        const indexes = Cart.schema.indexes().map(([fields, options]) => ({
            fields,
            name: options.name,
            options,
        }));

        expect(indexes).toContainEqual({
            fields: { restaurantId: 1, ownerId: 1 },
            name: "cart_active_owner_unique",
            options: expect.objectContaining({
                unique: true,
                partialFilterExpression: { status: "active" },
            }),
        });
        expect(indexes).toContainEqual({
            fields: { shareToken: 1 },
            name: "cart_share_token_unique",
            options: expect.objectContaining({
                unique: true,
                partialFilterExpression: { shareToken: { $type: "string" } },
            }),
        });
        expect(indexes).toContainEqual({
            fields: { "participants.userId": 1, status: 1 },
            name: "cart_participant_lookup",
            options: expect.any(Object),
        });
    });
});
