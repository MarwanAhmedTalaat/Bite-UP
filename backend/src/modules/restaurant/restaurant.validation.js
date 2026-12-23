const { z } = require("zod");
const {
    publicImageUrlSchema,
    publicImageContentTypeSchema,
    publicImageSizeSchema,
} = require("../../core/validation/publicMedia");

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

const updateRestaurantSchema = z.object({
    name: z.string().trim().min(2).max(100).optional(),
    description: z.string().trim().min(1).max(1000).optional(),
    contactPhone: egyptianPhone.optional(),
    address: addressSchema.optional(),
    logoUrl: publicImageUrlSchema.nullable().optional(),
    coverImageUrl: publicImageUrlSchema.nullable().optional(),
}).strict().refine(data => Object.keys(data).length > 0, {
    message: "At least one field must be provided",
});

const restaurantImageUploadSchema = z.object({
    kind: z.enum(["logo", "cover"]),
    contentType: publicImageContentTypeSchema,
    sizeBytes: publicImageSizeSchema,
}).strict();

const availabilitySchema = z.object({
    isOpen: z.boolean(),
}).strict();

const suspendRestaurantSchema = z.object({
    reason: z.string().trim().min(3).max(500).optional(),
}).strict().default({});

const publicRestaurantListQuerySchema = z.object({
    isOpen: z.enum(["true", "false"]).transform(value => value === "true").optional(),
    page: z.coerce.number().int().min(1).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(20),
}).strict();

module.exports = {
    updateRestaurantSchema,
    restaurantImageUploadSchema,
    availabilitySchema,
    suspendRestaurantSchema,
    publicRestaurantListQuerySchema,
};
