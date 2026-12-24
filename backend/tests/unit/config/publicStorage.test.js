const {
    PUBLIC_IMAGE_TYPES,
    MAX_PUBLIC_IMAGE_SIZE,
    getPublicStorageConfig,
    toPublicS3ClientConfig,
    normalizePublicObjectKey,
    validatePublicImageUpload,
} = require("../../../src/config/publicStorage");

describe("Public Storage Configuration", () => {
    it("should read public settings and fall back to private storage settings", () => {
        const config = getPublicStorageConfig({
            PUBLIC_STORAGE_BUCKET: "public-test-bucket",
            PUBLIC_STORAGE_URL: "https://media.example.test/assets/",
            STORAGE_ENDPOINT: "https://account-id.r2.cloudflarestorage.com",
            STORAGE_REGION: "us-east-1",
            STORAGE_ACCESS_KEY_ID: "fallback-access-key",
            STORAGE_SECRET_ACCESS_KEY: "fallback-secret-key",
            STORAGE_FORCE_PATH_STYLE: "true",
        });

        expect(config).toEqual({
            endpoint: "https://account-id.r2.cloudflarestorage.com",
            bucket: "public-test-bucket",
            publicUrl: "https://media.example.test/assets",
            region: "us-east-1",
            accessKeyId: "fallback-access-key",
            secretAccessKey: "fallback-secret-key",
            forcePathStyle: true,
        });
        expect(toPublicS3ClientConfig(config)).toEqual({
            region: "us-east-1",
            endpoint: "https://account-id.r2.cloudflarestorage.com",
            forcePathStyle: true,
            requestChecksumCalculation: "WHEN_REQUIRED",
            responseChecksumValidation: "WHEN_REQUIRED",
            credentials: {
                accessKeyId: "fallback-access-key",
                secretAccessKey: "fallback-secret-key",
            },
        });
    });

    it("should prefer dedicated public settings and default the region to auto", () => {
        const config = getPublicStorageConfig({
            PUBLIC_STORAGE_BUCKET: "public-test-bucket",
            PUBLIC_STORAGE_URL: "https://cdn.example.test",
            PUBLIC_STORAGE_ENDPOINT: "https://public.example.test",
            PUBLIC_STORAGE_REGION: "eu-central-1",
            PUBLIC_STORAGE_ACCESS_KEY_ID: "public-access-key",
            PUBLIC_STORAGE_SECRET_ACCESS_KEY: "public-secret-key",
            PUBLIC_STORAGE_FORCE_PATH_STYLE: "false",
            STORAGE_ENDPOINT: "https://private.example.test",
            STORAGE_REGION: "us-west-1",
            STORAGE_ACCESS_KEY_ID: "private-access-key",
            STORAGE_SECRET_ACCESS_KEY: "private-secret-key",
            STORAGE_FORCE_PATH_STYLE: "true",
        });

        expect(config).toEqual({
            endpoint: "https://public.example.test",
            bucket: "public-test-bucket",
            publicUrl: "https://cdn.example.test",
            region: "eu-central-1",
            accessKeyId: "public-access-key",
            secretAccessKey: "public-secret-key",
            forcePathStyle: false,
        });

        expect(getPublicStorageConfig({
            PUBLIC_STORAGE_BUCKET: "public-test-bucket",
            PUBLIC_STORAGE_URL: "https://cdn.example.test",
        })).toMatchObject({
            endpoint: "",
            region: "auto",
            accessKeyId: "",
            secretAccessKey: "",
            forcePathStyle: false,
        });
    });

    it("should reject invalid URLs, path style values, and incomplete credentials", () => {
        expect(() => getPublicStorageConfig({
            PUBLIC_STORAGE_URL: "cdn.example.test",
        })).toThrow("PUBLIC_STORAGE_URL must be a valid http(s) URL");

        expect(() => getPublicStorageConfig({
            PUBLIC_STORAGE_URL: "ftp://cdn.example.test",
        })).toThrow("PUBLIC_STORAGE_URL must be a valid http(s) URL");

        expect(() => getPublicStorageConfig({
            PUBLIC_STORAGE_ENDPOINT: "not-a-url",
        })).toThrow("PUBLIC_STORAGE_ENDPOINT must be a valid http(s) URL");

        expect(() => getPublicStorageConfig({
            PUBLIC_STORAGE_FORCE_PATH_STYLE: "yes",
        })).toThrow("PUBLIC_STORAGE_FORCE_PATH_STYLE must be true or false");

        expect(() => getPublicStorageConfig({
            PUBLIC_STORAGE_ACCESS_KEY_ID: "public-access-key",
        })).toThrow(
            "PUBLIC_STORAGE_ACCESS_KEY_ID and PUBLIC_STORAGE_SECRET_ACCESS_KEY must be configured together"
        );

        expect(() => getPublicStorageConfig({
            PUBLIC_STORAGE_SECRET_ACCESS_KEY: "public-secret-key",
        })).toThrow(
            "PUBLIC_STORAGE_ACCESS_KEY_ID and PUBLIC_STORAGE_SECRET_ACCESS_KEY must be configured together"
        );
    });

    it("should normalize safe public object keys and reject unsafe keys", () => {
        expect(normalizePublicObjectKey("  /avatars//user-1/./photo.jpg  ")).toBe(
            "avatars/user-1/photo.jpg"
        );

        for (const key of [
            "",
            "   ",
            "/",
            "../secret.jpg",
            "avatars/../secret.jpg",
            "avatars\\user-1\\photo.jpg",
            "avatars/user-1/\u0000.jpg",
            null,
        ]) {
            expect(() => normalizePublicObjectKey(key)).toThrow();
        }
    });

    it("should enforce allowed public image types and size limits", () => {
        expect(PUBLIC_IMAGE_TYPES).toEqual(["image/jpeg", "image/png", "image/webp"]);
        expect(MAX_PUBLIC_IMAGE_SIZE).toBe(5 * 1024 * 1024);

        for (const contentType of PUBLIC_IMAGE_TYPES) {
            expect(
                validatePublicImageUpload({
                    contentType,
                    sizeBytes: MAX_PUBLIC_IMAGE_SIZE,
                })
            ).toEqual({ contentType, sizeBytes: MAX_PUBLIC_IMAGE_SIZE });
        }

        for (const upload of [
            { contentType: "image/gif", sizeBytes: 1024 },
            { contentType: "application/pdf", sizeBytes: 1024 },
            { contentType: "image/jpeg", sizeBytes: 0 },
            { contentType: "image/jpeg", sizeBytes: 1024.5 },
            { contentType: "image/jpeg", sizeBytes: MAX_PUBLIC_IMAGE_SIZE + 1 },
        ]) {
            expect(() => validatePublicImageUpload(upload)).toThrow();
        }
    });
});
