const {
    DEFAULT_STORAGE_REGION,
    toS3ClientConfig,
    readValue,
    parseBoolean,
    validateHttpUrl,
    assertCredentialPair,
} = require("./storage");

const PUBLIC_IMAGE_TYPES = Object.freeze([
    "image/jpeg",
    "image/png",
    "image/webp",
]);
const MAX_PUBLIC_IMAGE_SIZE = 5 * 1024 * 1024;

const getPublicStorageConfig = (env = process.env) => {
    const endpoint = validateHttpUrl(
        readValue(env.PUBLIC_STORAGE_ENDPOINT) || readValue(env.STORAGE_ENDPOINT),
        "PUBLIC_STORAGE_ENDPOINT"
    );
    const bucket = readValue(env.PUBLIC_STORAGE_BUCKET);
    const publicUrl = validateHttpUrl(
        readValue(env.PUBLIC_STORAGE_URL),
        "PUBLIC_STORAGE_URL",
        true
    );
    const region =
        readValue(env.PUBLIC_STORAGE_REGION) ||
        readValue(env.STORAGE_REGION) ||
        DEFAULT_STORAGE_REGION;
    const accessKeyId =
        readValue(env.PUBLIC_STORAGE_ACCESS_KEY_ID) ||
        readValue(env.STORAGE_ACCESS_KEY_ID);
    const secretAccessKey =
        readValue(env.PUBLIC_STORAGE_SECRET_ACCESS_KEY) ||
        readValue(env.STORAGE_SECRET_ACCESS_KEY);
    const forcePathStyle = parseBoolean(
        readValue(env.PUBLIC_STORAGE_FORCE_PATH_STYLE) ||
        env.STORAGE_FORCE_PATH_STYLE,
        "PUBLIC_STORAGE_FORCE_PATH_STYLE"
    );

    assertCredentialPair(
        accessKeyId,
        secretAccessKey,
        "PUBLIC_STORAGE_ACCESS_KEY_ID",
        "PUBLIC_STORAGE_SECRET_ACCESS_KEY"
    );

    return {
        endpoint,
        bucket,
        publicUrl,
        region,
        accessKeyId,
        secretAccessKey,
        forcePathStyle,
    };
};

const toPublicS3ClientConfig = config => ({
    ...toS3ClientConfig(config),
    requestChecksumCalculation: "WHEN_REQUIRED",
    responseChecksumValidation: "WHEN_REQUIRED",
});

const normalizePublicObjectKey = key => {
    if (typeof key !== "string") {
        throw new Error("Public object key is required");
    }

    const trimmed = key.trim();
    if (!trimmed) {
        throw new Error("Public object key is required");
    }
    if (/[\x00-\x1f\x7f]/.test(trimmed) || trimmed.includes("\\")) {
        throw new Error("Public object key is invalid");
    }

    const segments = trimmed
        .split("/")
        .filter(segment => segment.length > 0 && segment !== ".");
    if (segments.length === 0 || segments.some(segment => segment === "..")) {
        throw new Error("Public object key is invalid");
    }

    return segments.join("/");
};

const validatePublicImageUpload = ({ contentType, sizeBytes } = {}) => {
    if (!PUBLIC_IMAGE_TYPES.includes(contentType)) {
        throw new Error("Unsupported public image type");
    }
    if (
        !Number.isInteger(sizeBytes) ||
        sizeBytes < 1 ||
        sizeBytes > MAX_PUBLIC_IMAGE_SIZE
    ) {
        throw new Error("Public image size is invalid");
    }

    return { contentType, sizeBytes };
};

module.exports = {
    PUBLIC_IMAGE_TYPES,
    MAX_PUBLIC_IMAGE_SIZE,
    getPublicStorageConfig,
    toPublicS3ClientConfig,
    normalizePublicObjectKey,
    validatePublicImageUpload,
};
