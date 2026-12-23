const {
    updateOrderStatusSchema,
    orderListQuerySchema,
} = require("../../../../src/modules/order/order.validation");

describe("Order Validation", () => {
    describe("updateOrderStatusSchema", () => {
        it("should accept staff status targets", () => {
            for (const status of [
                "accepted",
                "preparing",
                "ready",
                "completed",
                "cancelled",
                "rejected",
            ]) {
                expect(updateOrderStatusSchema.safeParse({ status }).success).toBe(true);
            }
        });

        it("should reject pending, unknown, and missing statuses", () => {
            for (const payload of [{}, { status: "pending" }, { status: "shipped" }]) {
                expect(updateOrderStatusSchema.safeParse(payload).success).toBe(false);
            }
        });

        it("should reject unknown fields and non-string statuses", () => {
            expect(
                updateOrderStatusSchema.safeParse({ status: "accepted", note: "ok" }).success
            ).toBe(false);
            expect(updateOrderStatusSchema.safeParse({ status: 1 }).success).toBe(false);
        });
    });

    describe("orderListQuerySchema", () => {
        it("should default pagination and allow an optional status", () => {
            const defaults = orderListQuerySchema.safeParse({});
            expect(defaults.success).toBe(true);
            expect(defaults.data).toEqual({ page: 1, limit: 20 });

            const filtered = orderListQuerySchema.safeParse({
                status: "pending",
                page: "2",
                limit: "10",
            });
            expect(filtered.success).toBe(true);
            expect(filtered.data).toEqual({ status: "pending", page: 2, limit: 10 });
        });

        it("should reject unknown statuses and out-of-range pagination", () => {
            expect(orderListQuerySchema.safeParse({ status: "shipped" }).success).toBe(false);
            expect(orderListQuerySchema.safeParse({ page: 0 }).success).toBe(false);
            expect(orderListQuerySchema.safeParse({ limit: 51 }).success).toBe(false);
            expect(orderListQuerySchema.safeParse({ limit: 1.5 }).success).toBe(false);
        });

        it("should reject unknown query fields", () => {
            expect(orderListQuerySchema.safeParse({ customerId: "abc" }).success).toBe(false);
            expect(orderListQuerySchema.safeParse({ restaurantId: "abc" }).success).toBe(false);
            expect(orderListQuerySchema.safeParse({ page: "1", foo: "bar" }).success).toBe(false);
        });
    });
});
