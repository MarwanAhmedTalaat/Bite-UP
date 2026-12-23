jest.mock("../../../../src/modules/user/user.repository", () => ({
    getUser: jest.fn(),
}));
jest.mock("../../../../src/modules/session/session.service.js", () => ({
    isAccessSessionActive: jest.fn(),
}));
jest.mock("../../../../src/core/utils/token", () => ({
    verifyAccessToken: jest.fn(),
}));
jest.mock("../../../../src/modules/review/review.service");

const request = require("supertest");
const app = require("../../../../src/app");
const reviewService = require("../../../../src/modules/review/review.service");
const userRepo = require("../../../../src/modules/user/user.repository");
const sessionService = require("../../../../src/modules/session/session.service.js");
const token = require("../../../../src/core/utils/token");
const AppError = require("../../../../src/core/utils/AppError");

describe("Review Routes", () => {
    const restaurantId = "64b000000000000000000010";
    const orderId = "64b000000000000000000011";
    const reviewId = "64b000000000000000000012";

    const customer = {
        _id: "customer-1",
        role: "customer",
        accountStatus: "active",
        isDeleted: false,
    };

    const reviewsUrl = `/api/restaurants/${restaurantId}/reviews`;
    const mineUrl = `${reviewsUrl}/mine`;
    const myReviewUrl = `${mineUrl}/${reviewId}`;

    const review = {
        _id: reviewId,
        restaurantId,
        customerId: customer._id,
        orderId,
        rating: 5,
        comment: "Great food",
        createdAt: "2026-06-01T12:00:00.000Z",
        updatedAt: "2026-06-01T12:00:00.000Z",
    };

    const summary = { averageRating: 4.5, reviewCount: 2 };

    const authenticateAs = user => {
        token.verifyAccessToken.mockReturnValue({
            userId: user._id,
            sessionId: `${user._id}-session`,
        });
        userRepo.getUser.mockResolvedValue(user);
    };

    const call = (user, method, url, body) => {
        authenticateAs(user);
        const prepared = request(app)[method](url).set(
            "Authorization",
            "Bearer valid-token"
        );
        return body === undefined ? prepared : prepared.send(body);
    };

    beforeEach(() => {
        jest.clearAllMocks();
        sessionService.isAccessSessionActive.mockResolvedValue(true);
        reviewService.createReview.mockResolvedValue(review);
        reviewService.listMyReviews.mockResolvedValue({
            reviews: [review],
            pagination: { page: 1, limit: 20, total: 1 },
        });
        reviewService.getMyReview.mockResolvedValue(review);
        reviewService.updateMyReview.mockResolvedValue({
            ...review,
            rating: 4,
        });
        reviewService.deleteMyReview.mockResolvedValue(review);
        reviewService.listRestaurantReviews.mockResolvedValue({
            reviews: [review],
            summary,
            pagination: { page: 1, limit: 20, total: 1 },
        });
        reviewService.getRestaurantReviewSummary.mockResolvedValue(summary);
    });

    describe("Authentication", () => {
        it("should return 401 for protected review routes without a token", async () => {
            for (const [method, url, body] of [
                ["post", reviewsUrl, { orderId, rating: 5 }],
                ["get", mineUrl, undefined],
                ["get", myReviewUrl, undefined],
                ["patch", myReviewUrl, { rating: 4 }],
                ["delete", myReviewUrl, undefined],
            ]) {
                const prepared = request(app)[method](url);
                const response =
                    body === undefined ? await prepared : await prepared.send(body);
                expect(response.status).toBe(401);
            }
        });
    });

    describe("Public restaurant review routes", () => {
        it("should list restaurant reviews with summary and pagination", async () => {
            const response = await request(app).get(reviewsUrl);

            expect(response.status).toBe(200);
            expect(response.body).toEqual({
                success: true,
                results: 1,
                data: {
                    reviews: [review],
                    summary,
                    pagination: { page: 1, limit: 20, total: 1 },
                },
            });
            expect(reviewService.listRestaurantReviews).toHaveBeenCalledWith(
                restaurantId,
                {}
            );
        });

        it("should return the restaurant rating summary", async () => {
            const response = await request(app).get(`${reviewsUrl}/summary`);

            expect(response.status).toBe(200);
            expect(response.body).toEqual({
                success: true,
                data: { summary },
            });
            expect(reviewService.getRestaurantReviewSummary).toHaveBeenCalledWith(
                restaurantId
            );
        });

        it("should map unknown restaurants to 404", async () => {
            reviewService.listRestaurantReviews.mockRejectedValueOnce(
                new AppError(404, "Restaurant not found")
            );

            const response = await request(app).get(reviewsUrl);

            expect(response.status).toBe(404);
            expect(response.body).toEqual({
                success: false,
                message: "Restaurant not found",
            });
        });
    });

    describe("Customer review routes", () => {
        it("should create a review for the caller", async () => {
            const response = await call(customer, "post", reviewsUrl, {
                orderId,
                rating: 5,
                comment: "Great food",
            });

            expect(response.status).toBe(201);
            expect(response.body).toEqual({
                success: true,
                data: { review },
            });
            expect(reviewService.createReview).toHaveBeenCalledWith(
                restaurantId,
                customer,
                { orderId, rating: 5, comment: "Great food" }
            );
        });

        it("should validate create bodies before calling the service", async () => {
            for (const body of [
                {},
                { orderId, rating: 0 },
                { orderId, rating: 6 },
                { orderId, rating: 5, restaurantId },
                { orderId, rating: 5, comment: "a".repeat(501) },
            ]) {
                const response = await call(customer, "post", reviewsUrl, body);
                expect(response.status).toBe(400);
            }
            expect(reviewService.createReview).not.toHaveBeenCalled();
        });

        it("should list and view the caller's own reviews", async () => {
            const list = await call(customer, "get", mineUrl);
            expect(list.status).toBe(200);
            expect(list.body).toEqual({
                success: true,
                results: 1,
                data: {
                    reviews: [review],
                    pagination: { page: 1, limit: 20, total: 1 },
                },
            });
            expect(reviewService.listMyReviews).toHaveBeenCalledWith(
                restaurantId,
                customer,
                {}
            );

            const single = await call(customer, "get", myReviewUrl);
            expect(single.status).toBe(200);
            expect(single.body).toEqual({
                success: true,
                data: { review },
            });
            expect(reviewService.getMyReview).toHaveBeenCalledWith(
                restaurantId,
                customer,
                reviewId
            );
        });

        it("should update an owned review with validated input", async () => {
            const response = await call(customer, "patch", myReviewUrl, {
                rating: 4,
            });

            expect(response.status).toBe(200);
            expect(response.body).toEqual({
                success: true,
                data: { review: { ...review, rating: 4 } },
            });
            expect(reviewService.updateMyReview).toHaveBeenCalledWith(
                restaurantId,
                customer,
                reviewId,
                { rating: 4 }
            );

            for (const body of [{}, { rating: 9 }, { rating: 4, extra: true }]) {
                const invalid = await call(customer, "patch", myReviewUrl, body);
                expect(invalid.status).toBe(400);
            }
        });

        it("should delete an owned review with 204", async () => {
            const response = await call(customer, "delete", myReviewUrl);

            expect(response.status).toBe(204);
            expect(response.body).toEqual({});
            expect(reviewService.deleteMyReview).toHaveBeenCalledWith(
                restaurantId,
                customer,
                reviewId
            );
        });

        it("should map service errors to their status codes", async () => {
            reviewService.createReview.mockRejectedValueOnce(
                new AppError(409, "Review already exists")
            );
            const duplicate = await call(customer, "post", reviewsUrl, {
                orderId,
                rating: 5,
            });
            expect(duplicate.status).toBe(409);

            reviewService.createReview.mockRejectedValueOnce(
                new AppError(409, "Order is not completed")
            );
            const incomplete = await call(customer, "post", reviewsUrl, {
                orderId,
                rating: 5,
            });
            expect(incomplete.status).toBe(409);

            reviewService.createReview.mockRejectedValueOnce(
                new AppError(404, "Order not found")
            );
            const missingOrder = await call(customer, "post", reviewsUrl, {
                orderId,
                rating: 5,
            });
            expect(missingOrder.status).toBe(404);

            reviewService.getMyReview.mockRejectedValueOnce(
                new AppError(404, "Review not found")
            );
            const missingReview = await call(customer, "get", myReviewUrl);
            expect(missingReview.status).toBe(404);
        });
    });
});
