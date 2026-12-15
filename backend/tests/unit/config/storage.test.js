const {
    DEFAULT_STORAGE_REGION,
    getStorageConfig,
    toS3ClientConfig,
} = require("../../../src/config/storage");

describe("Storage Configuration", () => {
    it("should read provider-agnostic S3-compatible settings and default the region to auto", () => {
        const config = getStorageConfig({
            STORAGE_ENDPOINT: "https://account-id.r2.cloudflarestorage.com",
            STORAGE_BUCKET: "private-test-bucket",
            STORAGE_ACCESS_KEY_ID: "test-access-key",
            STORAGE_SECRET_ACCESS_KEY: "test-secret-key",
            STORAGE_FORCE_PATH_STYLE: "true",
        });

        expect(DEFAULT_STORAGE_REGION).toBe("auto");
        expect(config).toEqual({
            endpoint: "https://account-id.r2.cloudflarestorage.com",
            bucket: "private-test-bucket",
            region: "auto",
            accessKeyId: "test-access-key",
            secretAccessKey: "test-secret-key",
            forcePathStyle: true,
        });
    });

    it("should default path style to false and keep the endpoint optional", () => {
        const config = getStorageConfig({
            STORAGE_BUCKET: "private-test-bucket",
            STORAGE_REGION: "  eu-west-1  ",
            STORAGE_FORCE_PATH_STYLE: "FALSE",
        });

        expect(config).toEqual({
            endpoint: "",
            bucket: "private-test-bucket",
            region: "eu-west-1",
            accessKeyId: "",
            secretAccessKey: "",
            forcePathStyle: false,
        });
    });

    it("should build an S3Client config for custom endpoints and credentials", () => {
        const config = getStorageConfig({
            STORAGE_ENDPOINT: "https://objectstorage.example.test",
            STORAGE_BUCKET: "private-test-bucket",
            STORAGE_REGION: "",
            STORAGE_ACCESS_KEY_ID: "test-access-key",
            STORAGE_SECRET_ACCESS_KEY: "test-secret-key",
            STORAGE_FORCE_PATH_STYLE: "true",
        });

        expect(toS3ClientConfig(config)).toEqual({
            region: "auto",
            endpoint: "https://objectstorage.example.test",
            forcePathStyle: true,
            credentials: {
                accessKeyId: "test-access-key",
                secretAccessKey: "test-secret-key",
            },
        });
    });

    it("should omit optional endpoint and credentials for the default provider chain", () => {
        const config = getStorageConfig({
            STORAGE_BUCKET: "private-test-bucket",
        });

        expect(toS3ClientConfig(config)).toEqual({
            region: "auto",
            forcePathStyle: false,
        });
    });

    it("should reject invalid path style values, incomplete credentials, and invalid endpoints", () => {
        expect(() => getStorageConfig({
            STORAGE_FORCE_PATH_STYLE: "yes",
        })).toThrow("STORAGE_FORCE_PATH_STYLE must be true or false");

        expect(() => getStorageConfig({
            STORAGE_ACCESS_KEY_ID: "test-access-key",
        })).toThrow(
            "STORAGE_ACCESS_KEY_ID and STORAGE_SECRET_ACCESS_KEY must be configured together"
        );

        expect(() => getStorageConfig({
            STORAGE_ACCESS_KEY_ID: "test-access-key",
            STORAGE_SECRET_ACCESS_KEY: "test-secret-key",
            STORAGE_ENDPOINT: "s3.example.test",
        })).toThrow("STORAGE_ENDPOINT must be a valid http(s) URL");

        expect(() => getStorageConfig({
            STORAGE_ENDPOINT: "ftp://s3.example.test",
        })).toThrow("STORAGE_ENDPOINT must be a valid http(s) URL");
    });
});
