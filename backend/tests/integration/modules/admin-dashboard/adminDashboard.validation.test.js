const {
    adminOverviewQuerySchema,
    adminRestaurantsQuerySchema,
    adminRestaurantStatusSchema,
    adminOrdersQuerySchema,
} = require("../../../../src/modules/admin-dashboard/adminDashboard.validation");

describe("Admin Dashboard Validation", () => {
    describe("adminOverviewQuerySchema", () => {
        it("should accept an empty query", () => {
            const result = adminOverviewQuerySchema.safeParse({});

            expect(result.success).toBe(true);
            expect(result.data).toEqual({});
        });

        it("should reject any filter on the overview", () => {
            for (const query of [
                { limit: "10" },
                { status: "active" },
                { role: "admin" },
            ]) {
                expect(adminOverviewQuerySchema.safeParse(query).success).toBe(false);
            }
        });
    });

    describe("adminRestaurantsQuerySchema", () => {
        it("should apply list defaults", () => {
            const result = adminRestaurantsQuerySchema.safeParse({});

            expect(result.success).toBe(true);
            expect(result.data).toEqual({ page: 1, limit: 20 });
        });

        it("should parse status, approval and pagination filters", () => {
            const result = adminRestaurantsQuerySchema.safeParse({
                status: "suspended",
                approval: "pending",
                page: "2",
                limit: "10",
            });

            expect(result.success).toBe(true);
            expect(result.data).toEqual({
                status: "suspended",
                approval: "pending",
                page: 2,
                limit: 10,
            });
        });

        it("should parse both approved and pending approval filters", () => {
            for (const approval of ["approved", "pending"]) {
                const result = adminRestaurantsQuerySchema.safeParse({ approval });
                expect(result.success).toBe(true);
                expect(result.data.approval).toBe(approval);
            }
        });

        it("should reject invalid or unknown restaurant filters", () => {
            for (const query of [
                { status: "deleted" },
                { approval: "rejected" },
                { page: "0" },
                { limit: "51" },
                { ownerId: "64b000000000000000000010" },
                { isPublic: "true" },
            ]) {
                expect(adminRestaurantsQuerySchema.safeParse(query).success).toBe(false);
            }
        });
    });

    describe("adminRestaurantStatusSchema", () => {
        it("should accept approve and activate actions", () => {
            for (const action of ["approve", "activate"]) {
                const result = adminRestaurantStatusSchema.safeParse({ action });
                expect(result.success).toBe(true);
                expect(result.data).toEqual({ action });
            }
        });

        it("should accept suspend with and without a trimmed reason", () => {
            const withoutReason = adminRestaurantStatusSchema.safeParse({
                action: "suspend",
            });
            expect(withoutReason.success).toBe(true);
            expect(withoutReason.data).toEqual({ action: "suspend" });

            const withReason = adminRestaurantStatusSchema.safeParse({
                action: "suspend",
                reason: "  Hygiene violation  ",
            });
            expect(withReason.success).toBe(true);
            expect(withReason.data).toEqual({
                action: "suspend",
                reason: "Hygiene violation",
            });
        });

        it("should reject invalid actions and extra fields", () => {
            for (const payload of [
                {},
                { action: "delete" },
                { action: "approve", isPublic: true },
                { action: "activate", adminStatus: "active" },
            ]) {
                expect(adminRestaurantStatusSchema.safeParse(payload).success).toBe(false);
            }
        });

        it("should reject invalid reasons and reasons on non-suspend actions", () => {
            for (const payload of [
                { action: "suspend", reason: "no" },
                { action: "suspend", reason: "r".repeat(501) },
                { action: "approve", reason: "Hygiene violation" },
                { action: "activate", reason: "Hygiene violation" },
            ]) {
                expect(adminRestaurantStatusSchema.safeParse(payload).success).toBe(false);
            }
        });
    });

    describe("adminOrdersQuerySchema", () => {
        it("should apply list defaults", () => {
            const result = adminOrdersQuerySchema.safeParse({});

            expect(result.success).toBe(true);
            expect(result.data).toEqual({ page: 1, limit: 20 });
        });

        it("should parse status, issue, date and pagination filters", () => {
            const result = adminOrdersQuerySchema.safeParse({
                status: "cancelled",
                issue: "true",
                from: "2026-06-01T00:00:00.000Z",
                to: "2026-06-30T23:59:59.000Z",
                page: "2",
                limit: "10",
            });

            expect(result.success).toBe(true);
            expect(result.data).toEqual({
                status: "cancelled",
                issue: true,
                from: new Date("2026-06-01T00:00:00.000Z"),
                to: new Date("2026-06-30T23:59:59.000Z"),
                page: 2,
                limit: 10,
            });
        });

        it("should parse issue false", () => {
            const result = adminOrdersQuerySchema.safeParse({ issue: "false" });

            expect(result.success).toBe(true);
            expect(result.data.issue).toBe(false);
        });

        it("should reject invalid or unknown order filters", () => {
            for (const query of [
                { status: "shipped" },
                { issue: "yes" },
                { issue: true },
                { from: "not-a-date" },
                { page: "0" },
                { limit: "51" },
                { restaurantId: "64b000000000000000000010" },
                { customerId: "64b000000000000000000011" },
            ]) {
                expect(adminOrdersQuerySchema.safeParse(query).success).toBe(false);
            }
        });

        it("should reject reversed date ranges", () => {
            const result = adminOrdersQuerySchema.safeParse({
                from: "2026-07-01T00:00:00.000Z",
                to: "2026-06-01T00:00:00.000Z",
            });

            expect(result.success).toBe(false);
        });
    });
});
