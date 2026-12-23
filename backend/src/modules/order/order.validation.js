const { z } = require("zod");

const orderStatusValues = [
    "pending",
    "accepted",
    "preparing",
    "ready",
    "completed",
    "cancelled",
    "rejected",
];

const staffStatusValues = [
    "accepted",
    "preparing",
    "ready",
    "completed",
    "cancelled",
    "rejected",
];

const updateOrderStatusSchema = z.object({
    status: z.enum(staffStatusValues),
}).strict();

const orderListQuerySchema = z.object({
    status: z.enum(orderStatusValues).optional(),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(20),
}).strict();

module.exports = {
    orderStatusValues,
    staffStatusValues,
    updateOrderStatusSchema,
    orderListQuerySchema,
};
