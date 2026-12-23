const {
    smartSuggestionQuerySchema,
} = require("../../../../src/modules/menu/menu.validation");

describe("Smart Suggestion Query Validation", () => {
    const categoryId = "64b000000000000000000010";

    it("should accept a budget and apply the default limit", () => {
        const result = smartSuggestionQuerySchema.safeParse({ budget: "25.5" });

        expect(result.success).toBe(true);
        expect(result.data).toEqual({ budget: 25.5, limit: 10 });
    });

    it("should coerce optional filters from query strings", () => {
        const result = smartSuggestionQuerySchema.safeParse({
            budget: "40",
            maxPrepMinutes: "20",
            categoryId,
            limit: "5",
        });

        expect(result.success).toBe(true);
        expect(result.data).toEqual({
            budget: 40,
            maxPrepMinutes: 20,
            categoryId,
            limit: 5,
        });
    });

    it("should reject a missing, non-positive, or non-finite budget", () => {
        for (const budget of [undefined, "0", "-5", "abc", "Infinity", null]) {
            expect(smartSuggestionQuerySchema.safeParse({ budget }).success).toBe(false);
        }
    });

    it("should reject unknown query parameters", () => {
        expect(
            smartSuggestionQuerySchema.safeParse({ budget: "10", currency: "EGP" }).success
        ).toBe(false);
        expect(
            smartSuggestionQuerySchema.safeParse({ budget: "10", isAvailable: "true" }).success
        ).toBe(false);
    });

    it("should reject malformed category ids", () => {
        for (const value of ["not-an-id", "64b00000000000000000001", "  "]) {
            expect(
                smartSuggestionQuerySchema.safeParse({ budget: "10", categoryId: value }).success
            ).toBe(false);
        }
    });

    it("should reject out-of-range prep times and limits", () => {
        for (const maxPrepMinutes of ["0", "-1", "1.5", "241", "abc"]) {
            expect(
                smartSuggestionQuerySchema.safeParse({ budget: "10", maxPrepMinutes }).success
            ).toBe(false);
        }

        for (const limit of ["0", "-1", "1.5", "51", "abc"]) {
            expect(
                smartSuggestionQuerySchema.safeParse({ budget: "10", limit }).success
            ).toBe(false);
        }
    });
});
