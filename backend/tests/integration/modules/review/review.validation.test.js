const {
    createReviewSchema,
    updateReviewSchema,
} = require("../../../../src/modules/review/review.validation");

describe("Review Validation", () => {
    describe("createReviewSchema", () => {
        it("should accept valid ratings and trim comments", () => {
            for (const rating of [1, 2, 3, 4, 5]) {
                expect(
                    createReviewSchema.safeParse({
                        orderId: "64b000000000000000000001",
                        rating,
                    }).success
                ).toBe(true);
            }

            const parsed = createReviewSchema.safeParse({
                orderId: "64b000000000000000000001",
                rating: 4,
                comment: "  Great food  ",
            });
            expect(parsed.success).toBe(true);
            expect(parsed.data.comment).toBe("Great food");
        });

        it("should reject missing order ids and ratings outside 1 to 5", () => {
            for (const payload of [
                {},
                { orderId: "64b000000000000000000001" },
                { rating: 5 },
                { orderId: "", rating: 5 },
                { orderId: "64b000000000000000000001", rating: 0 },
                { orderId: "64b000000000000000000001", rating: 6 },
                { orderId: "64b000000000000000000001", rating: 3.5 },
                { orderId: "64b000000000000000000001", rating: "5" },
            ]) {
                expect(createReviewSchema.safeParse(payload).success).toBe(false);
            }
        });

        it("should reject long comments and unknown fields", () => {
            expect(
                createReviewSchema.safeParse({
                    orderId: "64b000000000000000000001",
                    rating: 4,
                    comment: "a".repeat(501),
                }).success
            ).toBe(false);

            expect(
                createReviewSchema.safeParse({
                    orderId: "64b000000000000000000001",
                    rating: 4,
                    restaurantId: "64b000000000000000000002",
                }).success
            ).toBe(false);
        });
    });

    describe("updateReviewSchema", () => {
        it("should accept rating only, comment only, or both", () => {
            expect(updateReviewSchema.safeParse({ rating: 5 }).success).toBe(true);
            expect(updateReviewSchema.safeParse({ comment: "  Nice  " }).success).toBe(true);
            expect(
                updateReviewSchema.safeParse({ rating: 2, comment: "" }).success
            ).toBe(true);
        });

        it("should reject empty updates, invalid ratings, long comments, unknown fields", () => {
            for (const payload of [
                {},
                { rating: 0 },
                { rating: 6 },
                { rating: 2.5 },
                { comment: "a".repeat(501) },
                { rating: 5, extra: true },
                { orderId: "64b000000000000000000001" },
            ]) {
                expect(updateReviewSchema.safeParse(payload).success).toBe(false);
            }
        });
    });
});
