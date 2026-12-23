const { z } = require("zod");

const ratingSchema = z.number().int().min(1).max(5);

const commentSchema = z.string().trim().max(500);

const createReviewSchema = z.object({
    orderId: z.string().trim().min(1),
    rating: ratingSchema,
    comment: commentSchema.optional(),
}).strict();

const updateReviewSchema = z.object({
    rating: ratingSchema.optional(),
    comment: commentSchema.optional(),
}).strict().refine(data => Object.keys(data).length > 0, {
    message: "At least one field must be provided",
});

const reviewListQuerySchema = z.object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(20),
}).strict();

module.exports = {
    createReviewSchema,
    updateReviewSchema,
    reviewListQuerySchema,
};
