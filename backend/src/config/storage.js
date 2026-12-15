const DEFAULT_STORAGE_REGION = "auto";

const readValue = value => (typeof value === "string" ? value.trim() : "");

const parseForcePathStyle = value => {
    if (value === undefined || value === null) return false;
    if (typeof value === "boolean") return value;

    const normalized = String(value).trim().toLowerCase();
    if (!normalized) return false;
    if (normalized === "true") return true;
    if (normalized === "false") return false;
    throw new Error("STORAGE_FORCE_PATH_STYLE must be true or false");
};

const validateEndpoint = endpoint => {
    if (!endpoint) return "";
    try {
        const parsed = new URL(endpoint);
        if (!["http:", "https:"].includes(parsed.protocol)) {
            throw new Error("invalid protocol");
        }
        return endpoint;
    } catch (error) {
        throw new Error("STORAGE_ENDPOINT must be a valid http(s) URL");
    }
};

const getStorageConfig = (env = process.env) => {
    const endpoint = validateEndpoint(readValue(env.STORAGE_ENDPOINT));
    const bucket = readValue(env.STORAGE_BUCKET);
    const region = readValue(env.STORAGE_REGION) || DEFAULT_STORAGE_REGION;
    const accessKeyId = readValue(env.STORAGE_ACCESS_KEY_ID);
    const secretAccessKey = readValue(env.STORAGE_SECRET_ACCESS_KEY);
    const forcePathStyle = parseForcePathStyle(env.STORAGE_FORCE_PATH_STYLE);

    if ((accessKeyId && !secretAccessKey) || (!accessKeyId && secretAccessKey)) {
        throw new Error(
            "STORAGE_ACCESS_KEY_ID and STORAGE_SECRET_ACCESS_KEY must be configured together"
        );
    }

    return {
        endpoint,
        bucket,
        region,
        accessKeyId,
        secretAccessKey,
        forcePathStyle,
    };
};

const toS3ClientConfig = config => ({
    region: config.region,
    forcePathStyle: config.forcePathStyle,
    ...(config.endpoint && { endpoint: config.endpoint }),
    ...(config.accessKeyId && {
        credentials: {
            accessKeyId: config.accessKeyId,
            secretAccessKey: config.secretAccessKey,
        },
    }),
});

module.exports = {
    DEFAULT_STORAGE_REGION,
    getStorageConfig,
    toS3ClientConfig,
};
