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

const dashboardOverviewQuerySchema = z.object({}).strict();

const dashboardOrdersQuerySchema = z.object({
    status: z.enum(orderStatusValues).optional(),
    issue: queryBoolean.optional(),
    from: queryDate.optional(),
    to: queryDate.optional(),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(20),
}).strict().refine(dateRangeRefinement, dateRangeMessage);

const dashboardInsightsQuerySchema = z.object({
    from: queryDate.optional(),
    to: queryDate.optional(),
    limit: z.coerce.number().int().min(1).max(20).default(5),
}).strict().refine(dateRangeRefinement, dateRangeMessage);

module.exports = {
    dashboardOverviewQuerySchema,
    dashboardOrdersQuerySchema,
    dashboardInsightsQuerySchema,
};
