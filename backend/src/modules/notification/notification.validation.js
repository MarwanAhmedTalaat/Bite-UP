const { z } = require("zod");

const objectIdSchema = z
    .string()
    .trim()
    .regex(/^[0-9a-fA-F]{24}$/, "Invalid id");

const notificationTypes = [
    "restaurant_approved",
    "restaurant_suspended",
    "restaurant_activated",
    "application_approved",
    "application_rejected",
    "order_status_changed",
];

const notificationRefTypes = [
    "restaurant",
    "restaurant_application",
    "order",
];

const notificationListQuerySchema = z.object({
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(20),
    unreadOnly: z
        .enum(["true", "false"])
        .transform(value => value === "true")
        .optional(),
}).strict();

const notificationIdParamSchema = z.object({
    id: objectIdSchema,
}).strict();

const createNotificationSchema = z.object({
    recipientUserId: objectIdSchema,
    type: z.enum(notificationTypes),
    title: z.string().trim().min(1).max(120),
    message: z.string().trim().min(1).max(500),
    refType: z.enum(notificationRefTypes).optional(),
    refId: objectIdSchema.optional(),
}).strict().refine(
    data => (data.refType === undefined) === (data.refId === undefined),
    {
        message: "refType and refId must be provided together",
        path: ["refId"],
    }
);

module.exports = {
    notificationTypes,
    notificationRefTypes,
    notificationListQuerySchema,
    notificationIdParamSchema,
    createNotificationSchema,
};
