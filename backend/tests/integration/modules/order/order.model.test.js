const mongoose = require("mongoose");

const Order = require("../../../../src/modules/order/order.model");

describe("Order model", () => {
    const restaurantId = new mongoose.Types.ObjectId();
    const customerId = new mongoose.Types.ObjectId();
    const cartId = new mongoose.Types.ObjectId();
    const itemId = new mongoose.Types.ObjectId();
    const offerId = new mongoose.Types.ObjectId();

    const baseItem = (overrides = {}) => ({
        itemId,
        participantId: customerId,
        name: "Beef Burger",
        quantity: 2,
        unitOriginalPriceCents: 1999,
        unitDiscountCents: 300,
        unitFinalPriceCents: 1699,
        offerId,
        offerTitle: "Weekend Deal",
        ...overrides,
    });

    const baseOrder = (overrides = {}) => ({
        restaurantId,
        customerId,
        cartId,
        items: [baseItem()],
        participants: [
            {
                userId: customerId,
                itemCount: 1,
                quantity: 2,
                subtotalCents: 3998,
                discountCents: 600,
                totalCents: 3398,
            },
        ],
        totals: {
            itemCount: 1,
            quantity: 2,
            subtotalCents: 3998,
            discountCents: 600,
            totalCents: 3398,
        },
        ...overrides,
    });

    it("should apply lifecycle defaults for a new order", async () => {
        const order = new Order(baseOrder());

        await expect(order.validate()).resolves.toBeUndefined();
        expect(order.status).toBe("pending");
        expect(order.isGroup).toBe(false);
        expect(order.statusUpdatedAt).toBeInstanceOf(Date);
    });

    it("should reject missing required references and totals", async () => {
        for (const payload of [
            {},
            baseOrder({ restaurantId: undefined }),
            baseOrder({ customerId: undefined }),
            baseOrder({ cartId: undefined }),
            baseOrder({ totals: undefined }),
        ]) {
            await expect(new Order(payload).validate()).rejects.toThrow();
        }
    });

    it("should reject unknown order statuses", async () => {
        await expect(
            new Order(baseOrder({ status: "shipped" })).validate()
        ).rejects.toThrow();
        expect(() => new Order(baseOrder({ extra: true }))).toThrow();
    });

    it("should require at least one item and one participant", async () => {
        await expect(new Order(baseOrder({ items: [] })).validate()).rejects.toThrow();
        await expect(
            new Order(baseOrder({ participants: [] })).validate()
        ).rejects.toThrow();
    });

    it("should enforce item quantity and cent bounds", async () => {
        for (const item of [
            baseItem({ quantity: 0 }),
            baseItem({ quantity: 100 }),
            baseItem({ quantity: 1.5 }),
            baseItem({ unitOriginalPriceCents: -1 }),
            baseItem({ unitFinalPriceCents: -1 }),
            baseItem({ name: undefined }),
        ]) {
            await expect(
                new Order(baseOrder({ items: [item] })).validate()
            ).rejects.toThrow();
        }
    });

    it("should enforce non-negative integer totals", async () => {
        for (const totals of [
            { itemCount: 1, quantity: 2, subtotalCents: -1, discountCents: 0, totalCents: 1 },
            { itemCount: 1, quantity: 2, subtotalCents: 1, discountCents: 0, totalCents: 1.5 },
            { itemCount: 1, quantity: 2, subtotalCents: 1, discountCents: 0 },
        ]) {
            await expect(
                new Order(baseOrder({ totals })).validate()
            ).rejects.toThrow();
        }
    });

    it("should define access-pattern aligned indexes", () => {
        const indexes = Order.schema.indexes().map(([fields, options]) => ({
            fields,
            name: options.name,
            options,
        }));

        expect(indexes).toContainEqual({
            fields: { customerId: 1, createdAt: -1 },
            name: "order_customer_history",
            options: expect.any(Object),
        });
        expect(indexes).toContainEqual({
            fields: { restaurantId: 1, status: 1, createdAt: -1 },
            name: "order_restaurant_queue",
            options: expect.any(Object),
        });
        expect(indexes).toContainEqual({
            fields: { restaurantId: 1, createdAt: -1 },
            name: "order_restaurant_history",
            options: expect.any(Object),
        });
        expect(indexes).toContainEqual({
            fields: { cartId: 1 },
            name: "order_cart_unique",
            options: expect.objectContaining({ unique: true }),
        });
    });
});
