const { z } = require("zod");

const staffRole = z.enum(["manager", "cashier", "kitchen"]);

const addStaffSchema = z.object({
    userId: z.string().trim().min(1),
    role: staffRole,
}).strict();

const updateStaffSchema = z.object({
    role: staffRole.optional(),
    isActive: z.boolean().optional(),
}).strict().refine(data => Object.keys(data).length > 0, {
    message: "At least one field must be provided",
});

module.exports = {
    addStaffSchema,
    updateStaffSchema,
};
