const {
    createCartSchema,
    addCartItemSchema,
    updateCartItemSchema,
} = require("../../../../src/modules/cart/cart.validation");

describe("Cart Validation", () => {
    const itemId = "64b000000000000000000013";

    describe("createCartSchema", () => {
        it("should default isGroup to false and trim accepted booleans", () => {
            const solo = createCartSchema.safeParse({});
            expect(solo.success).toBe(true);
            expect(solo.data).toEqual({ isGroup: false });

            const group = createCartSchema.safeParse({ isGroup: true });
            expect(group.success).toBe(true);
            expect(group.data).toEqual({ isGroup: true });
        });

        it("should reject unknown fields and non-boolean values", () => {
            expect(createCartSchema.safeParse({ shareToken: "abc" }).success).toBe(false);
            expect(createCartSchema.safeParse({ isGroup: "true" }).success).toBe(false);
            expect(createCartSchema.safeParse({ isGroup: true, extra: 1 }).success).toBe(false);
        });
    });

    describe("addCartItemSchema", () => {
        it("should accept a valid item id and default quantity to 1", () => {
            const result = addCartItemSchema.safeParse({ itemId });

            expect(result.success).toBe(true);
            expect(result.data).toEqual({ itemId, quantity: 1 });
        });

        it("should coerce integer quantities and reject invalid ids", () => {
            expect(
                addCartItemSchema.safeParse({ itemId, quantity: "3" }).data.quantity
            ).toBe(3);
            expect(addCartItemSchema.safeParse({ itemId: "bad-id" }).success).toBe(false);
            expect(addCartItemSchema.safeParse({ itemId: "64B000000000000000000013" }).success).toBe(false);
            expect(addCartItemSchema.safeParse({}).success).toBe(false);
        });

        it("should reject zero, fractional, or out-of-range quantities", () => {
            for (const quantity of [0, -1, 1.5, 100]) {
                expect(addCartItemSchema.safeParse({ itemId, quantity }).success).toBe(false);
            }
        });

        it("should reject unknown fields", () => {
            expect(
                addCartItemSchema.safeParse({ itemId, price: 5 }).success
            ).toBe(false);
            expect(
                addCartItemSchema.safeParse({ itemId, participantId: itemId }).success
            ).toBe(false);
        });
    });

    describe("updateCartItemSchema", () => {
        it("should require an integer quantity between 1 and 99", () => {
            expect(updateCartItemSchema.safeParse({ quantity: 2 }).success).toBe(true);
            expect(updateCartItemSchema.safeParse({ quantity: "4" }).data.quantity).toBe(4);

            for (const payload of [{}, { quantity: 0 }, { quantity: 100 }, { quantity: 2.5 }]) {
                expect(updateCartItemSchema.safeParse(payload).success).toBe(false);
            }
        });

        it("should reject unknown fields", () => {
            expect(
                updateCartItemSchema.safeParse({ quantity: 2, itemId }).success
            ).toBe(false);
        });
    });
});
