const { z } = require("zod");

const itemIdField = z
    .string()
    .trim()
    .regex(/^[0-9a-f]{24}$/, "Invalid menu item id");

const quantityField = z.coerce.number().int().min(1).max(99);

const createCartSchema = z.object({
    isGroup: z.boolean().default(false),
}).strict();

const addCartItemSchema = z.object({
    itemId: itemIdField,
    quantity: quantityField.default(1),
}).strict();

const updateCartItemSchema = z.object({
    quantity: quantityField,
}).strict();

module.exports = {
    createCartSchema,
    addCartItemSchema,
    updateCartItemSchema,
};
