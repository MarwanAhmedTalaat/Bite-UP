const mongoose = require("mongoose");

const Review = require("../../../../src/modules/review/review.model");
const repository = require("../../../../src/modules/review/review.repository");

jest.mock("../../../../src/modules/review/review.model", () => ({
    create: jest.fn(),
    findOne: jest.fn(),
    find: jest.fn(),
    countDocuments: jest.fn(),
    findOneAndUpdate: jest.fn(),
    findOneAndDelete: jest.fn(),
    aggregate: jest.fn(),
}));

const createQuery = (resolvedValue = null) => {
    const query = {};
    for (const method of ["sort", "skip", "limit", "session"]) {
        query[method] = jest.fn().mockReturnThis();
    }
    query.lean = jest.fn().mockResolvedValue(resolvedValue);
    return query;
};

describe("Review Repository", () => {
    const restaurantId = "64b000000000000000000001";
    const customerId = "64b000000000000000000002";
    const orderId = "64b000000000000000000003";
    const reviewId = "64b000000000000000000004";
    const session = {};

    afterEach(() => jest.clearAllMocks());

    it("should create reviews with and without a transaction session", async () => {
        Review.create.mockResolvedValue([{ _id: reviewId }]);

        const withSession = await repository.createReview({ orderId }, session);
        const withoutSession = await repository.createReview({ orderId });

        expect(withSession).toEqual({ _id: reviewId });
        expect(withoutSession).toEqual({ _id: reviewId });
        expect(Review.create).toHaveBeenNthCalledWith(1, [{ orderId }], { session });
        expect(Review.create).toHaveBeenNthCalledWith(2, [{ orderId }], {});
    });

    it("should fetch one review by filter", async () => {
        const query = createQuery({ _id: reviewId });
        Review.findOne.mockReturnValue(query);

        const review = await repository.getReview({
            _id: reviewId,
            restaurantId,
            customerId,
        });

        expect(review).toEqual({ _id: reviewId });
        expect(Review.findOne).toHaveBeenCalledWith({
            _id: reviewId,
            restaurantId,
            customerId,
        });
        expect(query.lean).toHaveBeenCalled();
    });

    it("should list newest reviews first with pagination", async () => {
        const query = createQuery([{ _id: reviewId }]);
        Review.find.mockReturnValue(query);

        const reviews = await repository.listReviews(
            { restaurantId },
            { skip: 20, limit: 10 }
        );

        expect(reviews).toEqual([{ _id: reviewId }]);
        expect(Review.find).toHaveBeenCalledWith({ restaurantId });
        expect(query.sort).toHaveBeenCalledWith({ createdAt: -1 });
        expect(query.skip).toHaveBeenCalledWith(20);
        expect(query.limit).toHaveBeenCalledWith(10);
        expect(query.lean).toHaveBeenCalled();
    });

    it("should count reviews for one filter", async () => {
        Review.countDocuments.mockResolvedValue(4);

        const total = await repository.countReviews({ restaurantId });

        expect(total).toBe(4);
        expect(Review.countDocuments).toHaveBeenCalledWith({ restaurantId });
    });

    it("should update reviews with validators and an optional session", async () => {
        const withSession = createQuery({ _id: reviewId });
        const withoutSession = createQuery({ _id: reviewId });
        Review.findOneAndUpdate
            .mockReturnValueOnce(withSession)
            .mockReturnValueOnce(withoutSession);

        await repository.updateReview(
            { _id: reviewId, customerId },
            { $set: { rating: 4 } },
            session
        );
        await repository.updateReview({ _id: reviewId }, { $set: { comment: "New" } });

        expect(Review.findOneAndUpdate).toHaveBeenNthCalledWith(
            1,
            { _id: reviewId, customerId },
            { $set: { rating: 4 } },
            { returnDocument: "after", runValidators: true, session }
        );
        expect(Review.findOneAndUpdate).toHaveBeenNthCalledWith(
            2,
            { _id: reviewId },
            { $set: { comment: "New" } },
            { returnDocument: "after", runValidators: true }
        );
    });

    it("should delete one review by filter", async () => {
        const query = createQuery({ _id: reviewId });
        Review.findOneAndDelete.mockReturnValue(query);

        const deleted = await repository.deleteReview({
            _id: reviewId,
            customerId,
        });

        expect(deleted).toEqual({ _id: reviewId });
        expect(Review.findOneAndDelete).toHaveBeenCalledWith({
            _id: reviewId,
            customerId,
        });
        expect(query.lean).toHaveBeenCalled();
    });

    it("should aggregate the rating summary scoped to one restaurant", async () => {
        Review.aggregate.mockResolvedValue([
            { averageRating: 4.5, reviewCount: 2 },
        ]);

        const summary = await repository.getRatingSummary(restaurantId);

        expect(summary).toEqual({ averageRating: 4.5, reviewCount: 2 });
        const pipeline = Review.aggregate.mock.calls[0][0];
        expect(pipeline[0]).toEqual({
            $match: { restaurantId: new mongoose.Types.ObjectId(restaurantId) },
        });
        expect(pipeline[1]).toEqual({
            $group: {
                _id: "$restaurantId",
                averageRating: { $avg: "$rating" },
                reviewCount: { $sum: 1 },
            },
        });
    });

    it("should return null when a restaurant has no reviews", async () => {
        Review.aggregate.mockResolvedValue([]);

        const summary = await repository.getRatingSummary(restaurantId);

        expect(summary).toBeNull();
    });

    it("should aggregate the platform rating summary across all restaurants", async () => {
        Review.aggregate.mockResolvedValue([
            { averageRating: 4.2, reviewCount: 9 },
        ]);

        const summary = await repository.getPlatformRatingSummary();

        expect(summary).toEqual({ averageRating: 4.2, reviewCount: 9 });
        const pipeline = Review.aggregate.mock.calls[0][0];
        expect(pipeline[0]).toEqual({
            $group: {
                _id: null,
                averageRating: { $avg: "$rating" },
                reviewCount: { $sum: 1 },
            },
        });
        expect(pipeline[1]).toEqual({
            $project: {
                _id: 0,
                averageRating: 1,
                reviewCount: 1,
            },
        });
    });

    it("should return null when the platform has no reviews", async () => {
        Review.aggregate.mockResolvedValue([]);

        await expect(repository.getPlatformRatingSummary()).resolves.toBeNull();
    });
});
