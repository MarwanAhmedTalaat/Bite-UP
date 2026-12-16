const { z } = require("zod");
const {
    PUBLIC_IMAGE_TYPES,
    MAX_PUBLIC_IMAGE_SIZE,
} = require("../../config/publicStorage");

const publicImageUrlSchema = z.string().trim().min(1).max(2048).refine(value => {
    try {
        const parsed = new URL(value);
        return ["http:", "https:"].includes(parsed.protocol);
    } catch (error) {
        return false;
    }
}, "Please provide a valid public image URL");

const publicImageContentTypeSchema = z.enum(PUBLIC_IMAGE_TYPES);

const publicImageSizeSchema = z
    .number()
    .int()
    .min(1)
    .max(MAX_PUBLIC_IMAGE_SIZE);

const publicImageUploadSchema = z.object({
    contentType: publicImageContentTypeSchema,
    sizeBytes: publicImageSizeSchema,
}).strict();

module.exports = {
    publicImageUrlSchema,
    publicImageContentTypeSchema,
    publicImageSizeSchema,
    publicImageUploadSchema,
};
