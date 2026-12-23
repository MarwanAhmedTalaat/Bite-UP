const {
    dashboardOverviewQuerySchema,
    dashboardOrdersQuerySchema,
    dashboardInsightsQuerySchema,
} = require("../../../../src/modules/owner-dashboard/ownerDashboard.validation");

describe("Owner Dashboard Validation", () => {
    describe("dashboardOverviewQuerySchema", () => {
        it("should accept an empty query", () => {
            const result = dashboardOverviewQuerySchema.safeParse({});

            expect(result.success).toBe(true);
            expect(result.data).toEqual({});
        });

        it("should reject any filter on the overview", () => {
            for (const query of [
                { limit: "10" },
                { status: "completed" },
                { restaurantId: "64b000000000000000000010" },
            ]) {
                expect(dashboardOverviewQuerySchema.safeParse(query).success).toBe(
                    false
                );
            }
        });
    });

    describe("dashboardOrdersQuerySchema", () => {
        it("should apply list defaults", () => {
            const result = dashboardOrdersQuerySchema.safeParse({});

            expect(result.success).toBe(true);
            expect(result.data).toEqual({ page: 1, limit: 20 });
        });

        it("should parse status, issue, date and pagination filters", () => {
            const result = dashboardOrdersQuerySchema.safeParse({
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
            const result = dashboardOrdersQuerySchema.safeParse({ issue: "false" });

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
            ]) {
                expect(dashboardOrdersQuerySchema.safeParse(query).success).toBe(
                    false
                );
            }
        });

        it("should reject reversed date ranges", () => {
            const result = dashboardOrdersQuerySchema.safeParse({
                from: "2026-07-01T00:00:00.000Z",
                to: "2026-06-01T00:00:00.000Z",
            });

            expect(result.success).toBe(false);
        });
    });

    describe("dashboardInsightsQuerySchema", () => {
        it("should apply insight defaults", () => {
            const result = dashboardInsightsQuerySchema.safeParse({});

            expect(result.success).toBe(true);
            expect(result.data).toEqual({ limit: 5 });
        });

        it("should parse date range and limit filters", () => {
            const result = dashboardInsightsQuerySchema.safeParse({
                from: "2026-06-01T00:00:00.000Z",
                to: "2026-06-30T23:59:59.000Z",
                limit: "10",
            });

            expect(result.success).toBe(true);
            expect(result.data).toEqual({
                from: new Date("2026-06-01T00:00:00.000Z"),
                to: new Date("2026-06-30T23:59:59.000Z"),
                limit: 10,
            });
        });

        it("should reject invalid insight filters", () => {
            for (const query of [
                { limit: "0" },
                { limit: "21" },
                { from: "not-a-date" },
                { to: "not-a-date" },
                { status: "completed" },
                { extra: "value" },
            ]) {
                expect(dashboardInsightsQuerySchema.safeParse(query).success).toBe(
                    false
                );
            }

            const reversed = dashboardInsightsQuerySchema.safeParse({
                from: "2026-07-01T00:00:00.000Z",
                to: "2026-06-01T00:00:00.000Z",
            });
            expect(reversed.success).toBe(false);
        });
    });
});
