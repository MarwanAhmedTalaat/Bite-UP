const {
    DeleteObjectCommand,
    GetObjectCommand,
    HeadObjectCommand,
    PutObjectCommand,
    S3Client,
} = require("@aws-sdk/client-s3");
const { getSignedUrl } = require("@aws-sdk/s3-request-presigner");
const {
    getStorageConfig,
    toS3ClientConfig,
} = require("../../config/storage");

const createPrivateStorage = ({
    env = process.env,
    bucketName,
    client,
    createClient,
    getSignedUrl: signUrl = getSignedUrl,
} = {}) => {
    let resolvedClient = client || null;

    const getBucketName = () => {
        const bucket = bucketName === undefined
            ? getStorageConfig(env).bucket
            : bucketName;
        if (!bucket) throw new Error("STORAGE_BUCKET is not configured");
        return bucket;
    };

    const getClient = () => {
        if (!resolvedClient) {
            const clientConfig = toS3ClientConfig(getStorageConfig(env));
            resolvedClient = createClient
                ? createClient(clientConfig)
                : new S3Client(clientConfig);
        }
        return resolvedClient;
    };

    const validateKey = key => {
        if (typeof key !== "string" || !key.trim()) {
            throw new Error("S3 object key is required");
        }
        return key;
    };

    return {
        async createUploadUrl({
            key,
            contentType,
            contentLength,
            expiresIn = 300,
        }) {
            const bucket = getBucketName();
            const objectKey = validateKey(key);
            if (!contentType) throw new Error("S3 content type is required");
            if (!Number.isInteger(contentLength) || contentLength < 1) {
                throw new Error("S3 content length is required");
            }

            const command = new PutObjectCommand({
                Bucket: bucket,
                Key: objectKey,
                ContentType: contentType,
                ContentLength: contentLength,
                CacheControl: "private, no-store",
                IfNoneMatch: "*",
            });

            return {
                url: await signUrl(getClient(), command, { expiresIn }),
                expiresIn,
                headers: {
                    "Content-Type": contentType,
                    "Content-Length": String(contentLength),
                    "If-None-Match": "*",
                },
            };
        },

        async createDownloadUrl(key, fileName, expiresIn = 60) {
            const safeFileName = String(fileName || "document")
                .replace(/[\r\n"\\]/g, "_")
                .slice(0, 150);
            const command = new GetObjectCommand({
                Bucket: getBucketName(),
                Key: validateKey(key),
                ResponseContentDisposition: `attachment; filename="${safeFileName}"`,
            });

            return signUrl(getClient(), command, { expiresIn });
        },

        async headObject(key) {
            return getClient().send(new HeadObjectCommand({
                Bucket: getBucketName(),
                Key: validateKey(key),
            }));
        },

        async getObjectPrefix(key, byteCount = 8) {
            if (!Number.isInteger(byteCount) || byteCount < 1 || byteCount > 1024) {
                throw new Error("S3 object prefix length is invalid");
            }

            const response = await getClient().send(new GetObjectCommand({
                Bucket: getBucketName(),
                Key: validateKey(key),
                Range: `bytes=0-${byteCount - 1}`,
            }));

            if (!response.Body || !response.Body.transformToByteArray) {
                throw new Error("S3 object body cannot be read");
            }

            return Buffer.from(await response.Body.transformToByteArray());
        },

        async deleteObjects(keys) {
            if (!Array.isArray(keys)) {
                throw new Error("S3 object keys must be an array");
            }

            const objectKeys = [...new Set(keys.map(validateKey))];
            const activeClient = getClient();
            await Promise.all(objectKeys.map(key =>
                activeClient.send(new DeleteObjectCommand({
                    Bucket: getBucketName(),
                    Key: key,
                }))
            ));
            return { deletedCount: objectKeys.length };
        },
    };
};

const defaultStorage = createPrivateStorage();

module.exports = defaultStorage;
module.exports.createPrivateStorage = createPrivateStorage;
