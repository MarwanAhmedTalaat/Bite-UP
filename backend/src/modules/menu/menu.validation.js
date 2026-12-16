const { z } = require("zod");
const {
    publicImageUrlSchema,
    publicImageUploadSchema,
} = require("../../core/validation/publicMedia");

const nameField = z.string().trim().min(2).max(100);

const comboComponentsSchema = z.array(
    z.object({
        itemId: z.string().trim().min(1),
        quantity: z.coerce.number().int().min(1).max(10).default(1),
    }).strict()
).min(2).max(20).superRefine((components, context) => {
    const itemIds = components.map(component => component.itemId);
    if (new Set(itemIds).size !== itemIds.length) {
        context.addIssue({
            code: "custom",
            message: "Combo components must reference distinct items",
            path: ["comboComponents"],
        });
    }
});

const itemDetailsFields = {
    categoryId: z.string().trim().min(1),
    name: nameField,
    description: z.string().trim().min(1).max(1000).optional(),
    imageUrl: publicImageUrlSchema.nullable().optional(),
    price: z.number().min(0.01).max(100000),
    prepTimeMinutes: z.coerce.number().int().min(1).max(240).optional(),
};

const createCategorySchema = z.object({
    name: nameField,
    description: z.string().trim().min(1).max(500).optional(),
    sortOrder: z.coerce.number().int().min(0).max(1000).default(0),
}).strict();

const updateCategorySchema = z.object({
    name: nameField.optional(),
    description: z.string().trim().min(1).max(500).optional(),
    sortOrder: z.coerce.number().int().min(0).max(1000).optional(),
    isActive: z.boolean().optional(),
}).strict().refine(data => Object.keys(data).length > 0, {
    message: "At least one field must be provided",
});

const createItemSchema = z.discriminatedUnion("type", [
    z.object({
        type: z.literal("regular"),
        ...itemDetailsFields,
    }).strict(),
    z.object({
        type: z.literal("combo"),
        ...itemDetailsFields,
        comboComponents: comboComponentsSchema,
    }).strict(),
]);

const updateItemSchema = z.object({
    name: nameField.optional(),
    description: z.string().trim().min(1).max(1000).optional(),
    imageUrl: publicImageUrlSchema.nullable().optional(),
    price: z.number().min(0.01).max(100000).optional(),
    prepTimeMinutes: z.coerce.number().int().min(1).max(240).optional(),
    comboComponents: comboComponentsSchema.optional(),
}).strict().refine(data => Object.keys(data).length > 0, {
    message: "At least one field must be provided",
});

const menuItemImageUploadSchema = publicImageUploadSchema;

const itemAvailabilitySchema = z.object({
    isAvailable: z.boolean(),
}).strict();

const publicItemListQuerySchema = z.object({
    categoryId: z.string().trim().min(1).optional(),
}).strict();

const managedItemListQuerySchema = z.object({
    categoryId: z.string().trim().min(1).optional(),
    type: z.enum(["regular", "combo"]).optional(),
}).strict();

const objectIdQueryField = z.string().trim().regex(/^[0-9a-fA-F]{24}$/, "Invalid category id");

const smartSuggestionQuerySchema = z.object({
    budget: z.coerce.number().positive().max(100000),
    maxPrepMinutes: z.coerce.number().int().min(1).max(240).optional(),
    categoryId: objectIdQueryField.optional(),
    limit: z.coerce.number().int().min(1).max(50).default(10),
}).strict();

module.exports = {
    createCategorySchema,
    updateCategorySchema,
    createItemSchema,
    updateItemSchema,
    menuItemImageUploadSchema,
    itemAvailabilitySchema,
    publicItemListQuerySchema,
    managedItemListQuerySchema,
    smartSuggestionQuerySchema,
};
