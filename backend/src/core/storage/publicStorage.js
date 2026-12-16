const crypto = require("crypto");
const {
    DeleteObjectCommand,
    PutObjectCommand,
    S3Client,
} = require("@aws-sdk/client-s3");
const { getSignedUrl } = require("@aws-sdk/s3-request-presigner");
const {
    getPublicStorageConfig,
    normalizePublicObjectKey,
    toPublicS3ClientConfig,
    validatePublicImageUpload,
} = require("../../config/publicStorage");

const IMAGE_EXTENSIONS = Object.freeze({
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
});

const buildPublicImageKey = ({ prefix, contentType }) => {
    const extension = IMAGE_EXTENSIONS[contentType];
    if (!extension) throw new Error("Unsupported public image type");

    const safePrefix = String(prefix || "")
        .trim()
        .replace(/^\/+|\/+$/g, "")
        .replace(/\/+/g, "/");
    if (!safePrefix || safePrefix.split("/").includes("..")) {
        throw new Error("Public image prefix is invalid");
    }

    return `${safePrefix}/${crypto.randomUUID()}.${extension}`;
};

const removePublicImages = async (urls, storage = defaultPublicStorage) => {
    if (!Array.isArray(urls)) return;

    const keys = [];
    for (const url of urls) {
        const key = storage.keyFromPublicUrl(url);
        if (key && !keys.includes(key)) keys.push(key);
    }
    if (keys.length === 0) return;

    try {
        await storage.deleteObjects(keys);
    } catch (error) {
        return;
    }
};

const createPublicStorage = ({
    env = process.env,
    bucketName,
    publicBaseUrl,
    client,
    createClient,
    getSignedUrl: signUrl = getSignedUrl,
} = {}) => {
    let resolvedClient = client || null;

    const getBucketName = () => {
        const bucket = bucketName === undefined
            ? getPublicStorageConfig(env).bucket
            : bucketName;
        if (!bucket) throw new Error("PUBLIC_STORAGE_BUCKET is not configured");
        return bucket;
    };

    const getPublicBaseUrl = () => {
        const baseUrl = publicBaseUrl === undefined
            ? getPublicStorageConfig(env).publicUrl
            : String(publicBaseUrl || "").trim().replace(/\/+$/, "");
        if (!baseUrl) throw new Error("PUBLIC_STORAGE_URL is not configured");
        return baseUrl;
    };

    const getClient = () => {
        if (!resolvedClient) {
            const clientConfig = toPublicS3ClientConfig(
                getPublicStorageConfig(env)
            );
            resolvedClient = createClient
                ? createClient(clientConfig)
                : new S3Client(clientConfig);
        }
        return resolvedClient;
    };

    const buildPublicUrl = key => {
        const encodedKey = normalizePublicObjectKey(key)
            .split("/")
            .map(encodeURIComponent)
            .join("/");
        return `${getPublicBaseUrl()}/${encodedKey}`;
    };

    const keyFromPublicUrl = value => {
        if (typeof value !== "string" || !value) return null;

        let baseUrl;
        try {
            baseUrl = getPublicBaseUrl();
        } catch (error) {
            return null;
        }

        const prefix = `${baseUrl}/`;
        if (!value.startsWith(prefix)) return null;

        const encodedKey = value.slice(prefix.length).split(/[?#]/)[0];
        if (!encodedKey) return null;

        try {
            const decodedKey = encodedKey
                .split("/")
                .map(segment => decodeURIComponent(segment))
                .join("/");
            return normalizePublicObjectKey(decodedKey);
        } catch (error) {
            return null;
        }
    };

    const deleteObjectKeys = async keys => {
        if (!Array.isArray(keys)) {
            throw new Error("Public object keys must be an array");
        }

        const objectKeys = [...new Set(keys.map(normalizePublicObjectKey))];
        if (objectKeys.length === 0) return { deletedCount: 0 };

        const activeClient = getClient();
        const bucket = getBucketName();
        await Promise.all(objectKeys.map(key =>
            activeClient.send(new DeleteObjectCommand({
                Bucket: bucket,
                Key: key,
            }))
        ));
        return { deletedCount: objectKeys.length };
    };

    return {
        normalizeKey: normalizePublicObjectKey,
        buildPublicUrl,
        keyFromPublicUrl,

        async createImageUploadUrl({
            key,
            contentType,
            sizeBytes,
            expiresIn = 300,
        }) {
            const bucket = getBucketName();
            validatePublicImageUpload({ contentType, sizeBytes });
            const objectKey = normalizePublicObjectKey(key);
            const command = new PutObjectCommand({
                Bucket: bucket,
                Key: objectKey,
                ContentType: contentType,
                ContentLength: sizeBytes,
                CacheControl: "public, max-age=31536000, immutable",
                IfNoneMatch: "*",
            });

            return {
                url: await signUrl(getClient(), command, { expiresIn }),
                publicUrl: buildPublicUrl(objectKey),
                key: objectKey,
                expiresIn,
                headers: {
                    "Content-Type": contentType,
                    "Content-Length": String(sizeBytes),
                    "If-None-Match": "*",
                },
            };
        },

        async deleteObjects(keys) {
            return deleteObjectKeys(keys);
        },
    };
};

const defaultPublicStorage = createPublicStorage();

module.exports = defaultPublicStorage;
module.exports.createPublicStorage = createPublicStorage;
module.exports.buildPublicImageKey = buildPublicImageKey;
module.exports.removePublicImages = removePublicImages;
