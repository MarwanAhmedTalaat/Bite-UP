const mongoose = require("mongoose");

const service = require("../../../../src/modules/review/review.service");
const reviewRepo = require("../../../../src/modules/review/review.repository");
const orderRepo = require("../../../../src/modules/order/order.repository");
const restaurantService = require("../../../../src/modules/restaurant/restaurant.service");
const AppError = require("../../../../src/core/utils/AppError");

jest.mock("../../../../src/modules/review/review.repository", () => ({
    createReview: jest.fn(),
    getReview: jest.fn(),
    listReviews: jest.fn(),
    countReviews: jest.fn(),
    updateReview: jest.fn(),
    deleteReview: jest.fn(),
    getRatingSummary: jest.fn(),
}));
jest.mock("../../../../src/modules/order/order.repository", () => ({
    getOrder: jest.fn(),
}));
jest.mock("../../../../src/modules/restaurant/restaurant.service", () => ({
    getPublicRestaurant: jest.fn(),
}));

describe("Review Service", () => {
    const restaurantId = new mongoose.Types.ObjectId();
    const otherRestaurantId = new mongoose.Types.ObjectId();
    const customerId = new mongoose.Types.ObjectId();
    const orderId = new mongoose.Types.ObjectId();
    const reviewId = new mongoose.Types.ObjectId();
    const now = new Date("2026-06-01T12:00:00.000Z");

    const customer = { _id: customerId };
    const restaurant = { _id: restaurantId, name: "Nubaria Grill" };

    const makeOrder = (overrides = {}) => ({
        _id: orderId,
        restaurantId,
        customerId,
        status: "completed",
        ...overrides,
    });

    const makeReview = (overrides = {}) => ({
        _id: reviewId,
        restaurantId,
        customerId,
        orderId,
        rating: 5,
        comment: "Great food",
        createdAt: now,
        updatedAt: now,
        ...overrides,
    });

    beforeEach(() => {
        jest.clearAllMocks();
        restaurantService.getPublicRestaurant.mockResolvedValue({
            _id: restaurantId,
            name: "Nubaria Grill",
        });
        orderRepo.getOrder.mockResolvedValue(makeOrder());
        reviewRepo.getReview.mockResolvedValue(null);
        reviewRepo.createReview.mockImplementation(async data =>
            makeReview(data)
        );
        reviewRepo.listReviews.mockResolvedValue([makeReview()]);
        reviewRepo.countReviews.mockResolvedValue(1);
        reviewRepo.updateReview.mockImplementation(async (filter, update) =>
            makeReview({ ...update.$set })
        );
        reviewRepo.deleteReview.mockResolvedValue(makeReview());
        reviewRepo.getRatingSummary.mockResolvedValue({
            averageRating: 4.5,
            reviewCount: 2,
        });
    });

    describe("createReview", () => {
        it("should create a review for the caller's completed order", async () => {
            const review = await service.createReview(
                restaurantId.toString(),
                customer,
                {
                    orderId: orderId.toString(),
                    rating: 5,
                    comment: "  Great food  ",
                }
            );

            expect(restaurantService.getPublicRestaurant).toHaveBeenCalledWith(
                restaurantId.toString()
            );
            expect(orderRepo.getOrder).toHaveBeenCalledWith({
                _id: orderId.toString(),
                restaurantId: restaurantId.toString(),
                customerId,
            });
            expect(reviewRepo.getReview).toHaveBeenCalledWith({
                orderId: orderId.toString(),
            });
            expect(reviewRepo.createReview).toHaveBeenCalledWith({
                restaurantId,
                customerId,
                orderId: orderId.toString(),
                rating: 5,
                comment: "Great food",
            });
            expect(review).toEqual({
                _id: reviewId,
                restaurantId,
                customerId,
                orderId: orderId.toString(),
                rating: 5,
                comment: "Great food",
                createdAt: now,
                updatedAt: now,
            });
        });

        it("should store a null comment for missing or blank text", async () => {
            await service.createReview(restaurantId.toString(), customer, {
                orderId: orderId.toString(),
                rating: 4,
            });
            expect(reviewRepo.createReview).toHaveBeenLastCalledWith(
                expect.objectContaining({ comment: null })
            );

            await service.createReview(restaurantId.toString(), customer, {
                orderId: orderId.toString(),
                rating: 4,
                comment: "   ",
            });
            expect(reviewRepo.createReview).toHaveBeenLastCalledWith(
                expect.objectContaining({ comment: null })
            );
        });

        it("should gate on the public restaurant before reading the order", async () => {
            restaurantService.getPublicRestaurant.mockRejectedValueOnce(
                new AppError(404, "Restaurant not found")
            );

            await expect(
                service.createReview(restaurantId.toString(), customer, {
                    orderId: orderId.toString(),
                    rating: 5,
                })
            ).rejects.toMatchObject({
                status: 404,
                message: "Restaurant not found",
            });
            expect(orderRepo.getOrder).not.toHaveBeenCalled();
        });

        it("should reject malformed order ids", async () => {
            await expect(
                service.createReview(restaurantId.toString(), customer, {
                    orderId: "bad-id",
                    rating: 5,
                })
            ).rejects.toMatchObject({
                status: 400,
                message: "Invalid order id",
            });
            expect(orderRepo.getOrder).not.toHaveBeenCalled();
        });

        it("should hide missing and foreign orders behind a 404", async () => {
            orderRepo.getOrder.mockResolvedValueOnce(null);

            await expect(
                service.createReview(restaurantId.toString(), customer, {
                    orderId: orderId.toString(),
                    rating: 5,
                })
            ).rejects.toMatchObject({
                status: 404,
                message: "Order not found",
            });
            expect(orderRepo.getOrder).toHaveBeenCalledWith({
                _id: orderId.toString(),
                restaurantId: restaurantId.toString(),
                customerId,
            });
            expect(reviewRepo.createReview).not.toHaveBeenCalled();
        });

        it("should reject orders that are not completed", async () => {
            for (const status of [
                "pending",
                "accepted",
                "preparing",
                "ready",
                "cancelled",
                "rejected",
            ]) {
                orderRepo.getOrder.mockResolvedValueOnce(makeOrder({ status }));

                await expect(
                    service.createReview(restaurantId.toString(), customer, {
                        orderId: orderId.toString(),
                        rating: 5,
                    })
                ).rejects.toMatchObject({
                    status: 409,
                    message: "Order is not completed",
                });
            }
            expect(reviewRepo.createReview).not.toHaveBeenCalled();
        });

        it("should reject duplicate reviews for the same order", async () => {
            reviewRepo.getReview.mockResolvedValueOnce(makeReview());

            await expect(
                service.createReview(restaurantId.toString(), customer, {
                    orderId: orderId.toString(),
                    rating: 4,
                })
            ).rejects.toMatchObject({
                status: 409,
                message: "Review already exists",
            });
            expect(reviewRepo.createReview).not.toHaveBeenCalled();
        });

        it("should map a duplicate key race to the same conflict", async () => {
            const duplicate = new Error("E11000 duplicate key");
            duplicate.code = 11000;
            reviewRepo.createReview.mockRejectedValueOnce(duplicate);

            await expect(
                service.createReview(restaurantId.toString(), customer, {
                    orderId: orderId.toString(),
                    rating: 5,
                })
            ).rejects.toMatchObject({
                status: 409,
                message: "Review already exists",
            });
        });

        it("should pass through unexpected write errors", async () => {
            reviewRepo.createReview.mockRejectedValueOnce(
                new AppError(500, "Review write failed")
            );

            await expect(
                service.createReview(restaurantId.toString(), customer, {
                    orderId: orderId.toString(),
                    rating: 5,
                })
            ).rejects.toMatchObject({
                status: 500,
                message: "Review write failed",
            });
        });
    });

    describe("customer review reads and updates", () => {
        it("should list only the caller's reviews with pagination", async () => {
            const result = await service.listMyReviews(
                restaurantId.toString(),
                customer,
                { page: "2", limit: "5" }
            );

            expect(reviewRepo.listReviews).toHaveBeenCalledWith(
                { restaurantId: restaurantId.toString(), customerId },
                { skip: 5, limit: 5 }
            );
            expect(reviewRepo.countReviews).toHaveBeenCalledWith({
                restaurantId: restaurantId.toString(),
                customerId,
            });
            expect(result.reviews).toHaveLength(1);
            expect(result.pagination).toEqual({ page: 2, limit: 5, total: 1 });
        });

        it("should reject invalid review list filters", async () => {
            await expect(
                service.listMyReviews(restaurantId.toString(), customer, {
                    limit: "51",
                })
            ).rejects.toMatchObject({
                status: 400,
                message: "Invalid review filters",
            });
        });

        it("should get one owned review and hide foreign reviews", async () => {
            reviewRepo.getReview.mockResolvedValueOnce(makeReview());

            const review = await service.getMyReview(
                restaurantId.toString(),
                customer,
                reviewId.toString()
            );

            expect(reviewRepo.getReview).toHaveBeenCalledWith({
                _id: reviewId.toString(),
                restaurantId: restaurantId.toString(),
                customerId,
            });
            expect(review._id).toEqual(reviewId);

            reviewRepo.getReview.mockResolvedValueOnce(null);
            await expect(
                service.getMyReview(
                    restaurantId.toString(),
                    customer,
                    reviewId.toString()
                )
            ).rejects.toMatchObject({
                status: 404,
                message: "Review not found",
            });
        });

        it("should reject malformed review ids", async () => {
            for (const action of [
                () => service.getMyReview(restaurantId.toString(), customer, "bad-id"),
                () =>
                    service.updateMyReview(
                        restaurantId.toString(),
                        customer,
                        "bad-id",
                        { rating: 4 }
                    ),
                () =>
                    service.deleteMyReview(
                        restaurantId.toString(),
                        customer,
                        "bad-id"
                    ),
            ]) {
                await expect(action()).rejects.toMatchObject({
                    status: 400,
                    message: "Invalid review id",
                });
            }
        });

        it("should update only provided fields on an owned review", async () => {
            const updated = await service.updateMyReview(
                restaurantId.toString(),
                customer,
                reviewId.toString(),
                { rating: 4 }
            );

            expect(reviewRepo.updateReview).toHaveBeenCalledWith(
                {
                    _id: reviewId.toString(),
                    restaurantId: restaurantId.toString(),
                    customerId,
                },
                { $set: { rating: 4 } }
            );
            expect(updated.rating).toBe(4);

            await service.updateMyReview(
                restaurantId.toString(),
                customer,
                reviewId.toString(),
                { comment: "  Updated  " }
            );
            expect(reviewRepo.updateReview).toHaveBeenLastCalledWith(
                expect.any(Object),
                { $set: { comment: "Updated" } }
            );

            await service.updateMyReview(
                restaurantId.toString(),
                customer,
                reviewId.toString(),
                { comment: "   " }
            );
            expect(reviewRepo.updateReview).toHaveBeenLastCalledWith(
                expect.any(Object),
                { $set: { comment: null } }
            );
        });

        it("should 404 when updating a missing or foreign review", async () => {
            reviewRepo.updateReview.mockResolvedValueOnce(null);

            await expect(
                service.updateMyReview(
                    restaurantId.toString(),
                    customer,
                    reviewId.toString(),
                    { rating: 4 }
                )
            ).rejects.toMatchObject({
                status: 404,
                message: "Review not found",
            });
        });

        it("should delete an owned review and 404 when it is absent", async () => {
            const deleted = await service.deleteMyReview(
                restaurantId.toString(),
                customer,
                reviewId.toString()
            );

            expect(reviewRepo.deleteReview).toHaveBeenCalledWith({
                _id: reviewId.toString(),
                restaurantId: restaurantId.toString(),
                customerId,
            });
            expect(deleted._id).toEqual(reviewId);

            reviewRepo.deleteReview.mockResolvedValueOnce(null);
            await expect(
                service.deleteMyReview(
                    restaurantId.toString(),
                    customer,
                    reviewId.toString()
                )
            ).rejects.toMatchObject({
                status: 404,
                message: "Review not found",
            });
        });
    });

    describe("restaurant review listing and summary", () => {
        it("should list restaurant reviews with summary and pagination", async () => {
            const result = await service.listRestaurantReviews(
                restaurantId.toString(),
                { page: "1", limit: "10" }
            );

            expect(restaurantService.getPublicRestaurant).toHaveBeenCalledWith(
                restaurantId.toString()
            );
            expect(reviewRepo.listReviews).toHaveBeenCalledWith(
                { restaurantId: restaurantId.toString() },
                { skip: 0, limit: 10 }
            );
            expect(reviewRepo.countReviews).toHaveBeenCalledWith({
                restaurantId: restaurantId.toString(),
            });
            expect(reviewRepo.getRatingSummary).toHaveBeenCalledWith(
                restaurantId.toString()
            );
            expect(result.summary).toEqual({ averageRating: 4.5, reviewCount: 2 });
            expect(result.pagination).toEqual({ page: 1, limit: 10, total: 1 });
            expect(result.reviews).toHaveLength(1);
        });

        it("should round the average rating to two decimals", async () => {
            reviewRepo.getRatingSummary.mockResolvedValueOnce({
                averageRating: 4.3333333333,
                reviewCount: 3,
            });

            const result = await service.listRestaurantReviews(
                restaurantId.toString(),
                {}
            );

            expect(result.summary).toEqual({
                averageRating: 4.33,
                reviewCount: 3,
            });
        });

        it("should reject invalid filters and unknown restaurants", async () => {
            await expect(
                service.listRestaurantReviews(restaurantId.toString(), {
                    page: "0",
                })
            ).rejects.toMatchObject({
                status: 400,
                message: "Invalid review filters",
            });

            restaurantService.getPublicRestaurant.mockRejectedValueOnce(
                new AppError(404, "Restaurant not found")
            );
            await expect(
                service.getRestaurantReviewSummary(restaurantId.toString())
            ).rejects.toMatchObject({
                status: 404,
                message: "Restaurant not found",
            });
        });

        it("should return a zero summary when a restaurant has no reviews", async () => {
            reviewRepo.getRatingSummary.mockResolvedValueOnce(null);

            const summary = await service.getRestaurantReviewSummary(
                restaurantId.toString()
            );

            expect(summary).toEqual({ averageRating: 0, reviewCount: 0 });
        });

        it("should keep restaurant summary queries isolated", async () => {
            await service.getRestaurantReviewSummary(otherRestaurantId.toString());

            expect(reviewRepo.getRatingSummary).toHaveBeenCalledWith(
                otherRestaurantId.toString()
            );
        });
    });
});
