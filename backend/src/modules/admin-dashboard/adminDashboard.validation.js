const { z } = require("zod");
const { orderStatusValues } = require("../order/order.validation");

const queryBoolean = z
    .enum(["true", "false"])
    .transform(value => value === "true");

const queryDate = z.coerce.date();

const dateRangeRefinement = data =>
    !data.from || !data.to || data.from <= data.to;

const dateRangeMessage = {
    message: "from must be before or equal to to",
    path: ["from"],
};

const adminOverviewQuerySchema = z.object({}).strict();

const adminRestaurantsQuerySchema = z.object({
    status: z.enum(["active", "suspended"]).optional(),
    approval: z.enum(["approved", "pending"]).optional(),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(20),
}).strict();

const adminRestaurantStatusSchema = z.object({
    action: z.enum(["approve", "activate", "suspend"]),
    reason: z.string().trim().min(3).max(500).optional(),
}).strict().refine(
    data => data.action === "suspend" || data.reason === undefined,
    {
        message: "reason is only allowed when suspending",
        path: ["reason"],
    }
);

const adminOrdersQuerySchema = z.object({
    status: z.enum(orderStatusValues).optional(),
    issue: queryBoolean.optional(),
    from: queryDate.optional(),
    to: queryDate.optional(),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(20),
}).strict().refine(dateRangeRefinement, dateRangeMessage);

module.exports = {
    adminOverviewQuerySchema,
    adminRestaurantsQuerySchema,
    adminRestaurantStatusSchema,
    adminOrdersQuerySchema,
};
