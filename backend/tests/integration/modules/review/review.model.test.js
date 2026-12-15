const mongoose = require("mongoose");

const Review = require("../../../../src/modules/review/review.model");

describe("Review model", () => {
    const restaurantId = new mongoose.Types.ObjectId();
    const customerId = new mongoose.Types.ObjectId();
    const orderId = new mongoose.Types.ObjectId();

    const baseReview = (overrides = {}) => ({
        restaurantId,
        customerId,
        orderId,
        rating: 5,
        comment: "Great food",
        ...overrides,
    });

    it("should validate a complete review and default the comment to null", async () => {
        const review = new Review(baseReview());
        await expect(review.validate()).resolves.toBeUndefined();

        const withoutComment = new Review(baseReview({ comment: undefined }));
        await expect(withoutComment.validate()).resolves.toBeUndefined();
        expect(withoutComment.comment).toBeNull();
    });

    it("should reject missing references and ratings", async () => {
        for (const payload of [
            {},
            baseReview({ restaurantId: undefined }),
            baseReview({ customerId: undefined }),
            baseReview({ orderId: undefined }),
            baseReview({ rating: undefined }),
        ]) {
            await expect(new Review(payload).validate()).rejects.toThrow();
        }
    });

    it("should enforce integer rating bounds from 1 to 5", async () => {
        for (const rating of [0, 6, 2.5]) {
            await expect(
                new Review(baseReview({ rating })).validate()
            ).rejects.toThrow();
        }
    });

    it("should reject comments longer than 500 characters", async () => {
        await expect(
            new Review(baseReview({ comment: "a".repeat(501) })).validate()
        ).rejects.toThrow();
    });

    it("should reject unknown top-level fields", () => {
        expect(() => new Review(baseReview({ extra: true }))).toThrow();
    });

    it("should define access-pattern aligned indexes", () => {
        const indexes = Review.schema.indexes().map(([fields, options]) => ({
            fields,
            options,
        }));

        expect(indexes).toContainEqual({
            fields: { orderId: 1 },
            options: expect.objectContaining({
                name: "review_order_unique",
                unique: true,
            }),
        });
        expect(indexes).toContainEqual({
            fields: { restaurantId: 1, createdAt: -1 },
            options: expect.objectContaining({ name: "review_restaurant_feed" }),
        });
        expect(indexes).toContainEqual({
            fields: { customerId: 1, createdAt: -1 },
            options: expect.objectContaining({ name: "review_customer_history" }),
        });
    });
});
