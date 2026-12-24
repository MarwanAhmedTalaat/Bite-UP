const DEFAULT_STORAGE_REGION = "auto";

const readValue = value => (typeof value === "string" ? value.trim() : "");

const parseBoolean = (value, name) => {
    if (value === undefined || value === null) return false;
    if (typeof value === "boolean") return value;

    const normalized = String(value).trim().toLowerCase();
    if (!normalized) return false;
    if (normalized === "true") return true;
    if (normalized === "false") return false;
    throw new Error(`${name} must be true or false`);
};

const validateHttpUrl = (value, name, stripTrailingSlash = false) => {
    if (!value) return "";
    try {
        const parsed = new URL(value);
        if (!["http:", "https:"].includes(parsed.protocol)) {
            throw new Error("invalid protocol");
        }
        return stripTrailingSlash ? value.replace(/\/+$/, "") : value;
    } catch (error) {
        throw new Error(`${name} must be a valid http(s) URL`);
    }
};

const assertCredentialPair = (
    accessKeyId,
    secretAccessKey,
    accessKeyName,
    secretKeyName
) => {
    if ((accessKeyId && !secretAccessKey) || (!accessKeyId && secretAccessKey)) {
        throw new Error(
            `${accessKeyName} and ${secretKeyName} must be configured together`
        );
    }
};

const getStorageConfig = (env = process.env) => {
    const endpoint = validateHttpUrl(
        readValue(env.STORAGE_ENDPOINT),
        "STORAGE_ENDPOINT"
    );
    const bucket = readValue(env.STORAGE_BUCKET);
    const region = readValue(env.STORAGE_REGION) || DEFAULT_STORAGE_REGION;
    const accessKeyId = readValue(env.STORAGE_ACCESS_KEY_ID);
    const secretAccessKey = readValue(env.STORAGE_SECRET_ACCESS_KEY);
    const forcePathStyle = parseBoolean(
        env.STORAGE_FORCE_PATH_STYLE,
        "STORAGE_FORCE_PATH_STYLE"
    );

    assertCredentialPair(
        accessKeyId,
        secretAccessKey,
        "STORAGE_ACCESS_KEY_ID",
        "STORAGE_SECRET_ACCESS_KEY"
    );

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
    readValue,
    parseBoolean,
    validateHttpUrl,
    assertCredentialPair,
};
