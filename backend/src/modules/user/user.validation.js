const { z } = require("zod");
const {
    publicImageUrlSchema,
    publicImageUploadSchema,
} = require("../../core/validation/publicMedia");

    exports.userListQuerySchema = z.object({
        role: z.enum(["customer", "owner", "admin"]).optional(),
        accountStatus: z.enum([
            "active",
            "pending_activation",
            "suspended",
            "blocked",
        ]).optional(),
        page: z.coerce.number().int().min(1).default(1),
        limit: z.coerce.number().int().min(1).max(50).default(20),
    }).strict();

    exports.updateMeSchema = z.object({
        firstName: z.string().trim().min(3).max(20).optional(),
        lastName: z.string().trim().min(3).max(40).optional(),
        avatar: publicImageUrlSchema.nullable().optional(),
    }).strict().refine((data) => Object.keys(data).length > 0, {
        message: "At least one field must be provided"
    });

    exports.updateUserSchema = z.object({
        firstName: z.string().trim().min(3).max(20).optional(),
        lastName: z.string().trim().min(3).max(40).optional(),
        avatar: publicImageUrlSchema.nullable().optional(),
        role: z.enum(["customer", "owner", "admin"]).optional(),
        accountStatus: z.enum(["active", "suspended", "blocked"]).optional(),
    }).strict().refine((data) => Object.keys(data).length > 0, {
        message: "At least one field must be provided"
    });

    exports.avatarUploadSchema = publicImageUploadSchema;
