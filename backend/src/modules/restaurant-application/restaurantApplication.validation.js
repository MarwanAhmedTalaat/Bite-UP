const { z } = require("zod");

const egyptianPhone = z.string().trim().regex(
    /^(?:01[0125][0-9]{8}|\+201[0125][0-9]{8})$/,
    "Please enter a valid Egyptian phone number"
);

const addressSchema = z.object({
    city: z.literal("New Nubaria City"),
    district: z.string().trim().min(2).max(100),
    street: z.string().trim().min(2).max(150),
    building: z.string().trim().max(50).optional(),
    landmark: z.string().trim().max(150).optional(),
    latitude: z.number().min(-90).max(90).optional(),
    longitude: z.number().min(-180).max(180).optional(),
}).strict().refine(
    address => (address.latitude === undefined) === (address.longitude === undefined),
    "Latitude and longitude must be provided together"
);

const uploadSchema = z.object({
    kind: z.enum([
        "business_document",
        "owner_identity_document",
        "restaurant_photo",
    ]),
    originalName: z.string().trim().min(1).max(150),
    contentType: z.enum(["application/pdf", "image/jpeg", "image/png"]),
    sizeBytes: z.number().int().min(1).max(10 * 1024 * 1024),
}).strict().superRefine((upload, context) => {
    if (upload.kind === "restaurant_photo") {
        if (!upload.contentType.startsWith("image/")) {
            context.addIssue({
                code: "custom",
                message: "Restaurant photos must be image files",
                path: ["contentType"],
            });
        }
        if (upload.sizeBytes > 5 * 1024 * 1024) {
            context.addIssue({
                code: "custom",
                message: "Restaurant photos must be 5 MB or smaller",
                path: ["sizeBytes"],
            });
        }
    }
});

const createDraftSchema = z.object({
    applicant: z.object({
        firstName: z.string().trim().min(3).max(20),
        lastName: z.string().trim().min(3).max(40),
        email: z.string().trim().email().toLowerCase(),
        phone: egyptianPhone,
    }).strict(),
    restaurant: z.object({
        name: z.string().trim().min(2).max(100),
        description: z.string().trim().min(1).max(1000),
        contactPhone: egyptianPhone,
        address: addressSchema,
    }).strict(),
    documents: z.array(uploadSchema).min(2).max(8),
}).strict();

const rejectApplicationSchema = z.object({
    reason: z.string().trim().min(3).max(500),
}).strict();

const applicationListQuerySchema = z.object({
    status: z.enum(["pending", "approved", "rejected"]).optional(),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
}).strict();

module.exports = {
    createDraftSchema,
    rejectApplicationSchema,
    applicationListQuerySchema,
};
