const { z } = require("zod");

const titleField = z.string().trim().min(2).max(100);
const descriptionField = z.string().trim().min(1).max(500).optional();
const discountTypeField = z.enum(["percentage", "fixed"]);
const discountValueField = z.number().min(0.01).max(100000);
const priorityField = z.coerce.number().int().min(0).max(1000);
const dateField = z.coerce.date();

const validateOfferInvariants = (data, context) => {
    if (
        data.discountType === "percentage" &&
        data.discountValue !== undefined &&
        data.discountValue > 100
    ) {
        context.addIssue({
            code: "custom",
            message: "Percentage discount cannot exceed 100",
            path: ["discountValue"],
        });
    }

    if (data.startsAt && data.endsAt && data.endsAt <= data.startsAt) {
        context.addIssue({
            code: "custom",
            message: "Offer end date must be after start date",
            path: ["endsAt"],
        });
    }
};

const sharedCreateFields = {
    title: titleField,
    description: descriptionField,
    discountType: discountTypeField,
    discountValue: discountValueField,
    startsAt: dateField.optional(),
    endsAt: dateField.optional(),
    priority: priorityField.default(0),
};

const createOfferSchema = z.discriminatedUnion("targetType", [
    z.object({
        targetType: z.literal("item"),
        itemId: z.string().trim().min(1),
        ...sharedCreateFields,
    }).strict(),
    z.object({
        targetType: z.literal("category"),
        categoryId: z.string().trim().min(1),
        ...sharedCreateFields,
    }).strict(),
    z.object({
        targetType: z.literal("restaurant"),
        ...sharedCreateFields,
    }).strict(),
]).superRefine(validateOfferInvariants);

const updateOfferSchema = z.object({
    title: titleField.optional(),
    description: descriptionField,
    discountType: discountTypeField.optional(),
    discountValue: discountValueField.optional(),
    startsAt: dateField.optional(),
    endsAt: dateField.optional(),
    priority: priorityField.optional(),
    isActive: z.boolean().optional(),
}).strict().refine(data => Object.keys(data).length > 0, {
    message: "At least one field must be provided",
}).superRefine(validateOfferInvariants);

const offerStatusSchema = z.object({
    isActive: z.boolean(),
}).strict();

const managedOfferListQuerySchema = z.object({
    targetType: z.enum(["item", "category", "restaurant"]).optional(),
    isActive: z.enum(["true", "false"]).transform(value => value === "true").optional(),
}).strict();

module.exports = {
    createOfferSchema,
    updateOfferSchema,
    offerStatusSchema,
    managedOfferListQuerySchema,
};
