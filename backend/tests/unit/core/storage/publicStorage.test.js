const {
    createPublicStorage,
    buildPublicImageKey,
    removePublicImages,
} = require("../../../../src/core/storage/publicStorage");
const {
    DeleteObjectCommand,
    PutObjectCommand,
} = require("@aws-sdk/client-s3");

describe("Public Storage", () => {
    let client;
    let getSignedUrl;
    let storage;

    beforeEach(() => {
        client = { send: jest.fn().mockResolvedValue({}) };
        getSignedUrl = jest.fn().mockResolvedValue("https://upload.example.test/signed");
        storage = createPublicStorage({
            bucketName: "public-test-bucket",
            publicBaseUrl: "https://media.example.test/assets",
            client,
            getSignedUrl,
        });
    });

    it("should create a short-lived public image upload URL and clean public URL", async () => {
        const result = await storage.createImageUploadUrl({
            key: "/avatars//user-1/photo.jpg",
            contentType: "image/jpeg",
            sizeBytes: 2048,
        });

        const command = getSignedUrl.mock.calls[0][1];
        expect(command).toBeInstanceOf(PutObjectCommand);
        expect(command.input).toMatchObject({
            Bucket: "public-test-bucket",
            Key: "avatars/user-1/photo.jpg",
            ContentType: "image/jpeg",
            CacheControl: "public, max-age=31536000, immutable",
            IfNoneMatch: "*",
        });
        expect(command.input.ContentLength).toBeUndefined();
        expect(command.input.ServerSideEncryption).toBeUndefined();
        expect(getSignedUrl).toHaveBeenCalledWith(client, command, { expiresIn: 300 });
        expect(result).toEqual({
            url: "https://upload.example.test/signed",
            publicUrl: "https://media.example.test/assets/avatars/user-1/photo.jpg",
            key: "avatars/user-1/photo.jpg",
            expiresIn: 300,
            headers: {
                "Content-Type": "image/jpeg",
                "If-None-Match": "*",
            },
        });
        expect(result.headers).not.toHaveProperty("Content-Length");
    });

    it("should build encoded public URLs and extract managed object keys", () => {
        expect(storage.buildPublicUrl("/restaurants/r-1/logo/my logo.png")).toBe(
            "https://media.example.test/assets/restaurants/r-1/logo/my%20logo.png"
        );
        expect(
            storage.keyFromPublicUrl(
                "https://media.example.test/assets/restaurants/r-1/logo/my%20logo.png"
            )
        ).toBe("restaurants/r-1/logo/my logo.png");
        expect(
            storage.keyFromPublicUrl("https://other.example.test/assets/restaurants/r-1/logo.png")
        ).toBeNull();
        expect(storage.keyFromPublicUrl("https://media.example.test/assets/../secret")).toBeNull();
        expect(storage.keyFromPublicUrl("")).toBeNull();
    });

    it("should presign public image uploads against a custom S3-compatible endpoint", async () => {
        const compatibleStorage = createPublicStorage({
            env: {
                PUBLIC_STORAGE_BUCKET: "public-test-bucket",
                PUBLIC_STORAGE_URL: "https://media.example.test/assets",
                STORAGE_ENDPOINT: "https://objectstorage.example.test",
                STORAGE_REGION: "us-ashburn-1",
                STORAGE_ACCESS_KEY_ID: "test-access-key",
                STORAGE_SECRET_ACCESS_KEY: "test-secret-key",
                STORAGE_FORCE_PATH_STYLE: "true",
            },
        });

        const upload = await compatibleStorage.createImageUploadUrl({
            key: "restaurants/r-1/menu-items/item.jpg",
            contentType: "image/jpeg",
            sizeBytes: 1024,
        });

        const uploadUrl = new URL(upload.url);
        expect(uploadUrl.hostname).toBe("objectstorage.example.test");
        expect(uploadUrl.pathname).toBe(
            "/public-test-bucket/restaurants/r-1/menu-items/item.jpg"
        );
        expect(uploadUrl.searchParams.get("X-Amz-Expires")).toBe("300");
        expect(uploadUrl.searchParams.get("X-Amz-Credential")).toContain(
            "/us-ashburn-1/s3/aws4_request"
        );
        expect(uploadUrl.searchParams.get("x-amz-checksum-crc32")).toBeNull();
        expect(uploadUrl.searchParams.get("x-amz-sdk-checksum-algorithm")).toBeNull();
        expect(uploadUrl.searchParams.get("X-Amz-SignedHeaders")).not.toContain(
            "content-length"
        );
        expect(upload.headers).not.toHaveProperty("Content-Length");
        expect(upload.url).not.toContain("server-side-encryption");
        expect(upload.publicUrl).toBe(
            "https://media.example.test/assets/restaurants/r-1/menu-items/item.jpg"
        );
    });

    it("should create the S3 client lazily from environment configuration", async () => {
        const createClient = jest.fn(() => client);
        const configuredStorage = createPublicStorage({
            env: {
                PUBLIC_STORAGE_BUCKET: "public-test-bucket",
                PUBLIC_STORAGE_URL: "https://media.example.test/assets",
                PUBLIC_STORAGE_ENDPOINT: "https://account-id.r2.cloudflarestorage.com",
                PUBLIC_STORAGE_REGION: "auto",
                PUBLIC_STORAGE_ACCESS_KEY_ID: "test-access-key",
                PUBLIC_STORAGE_SECRET_ACCESS_KEY: "test-secret-key",
                PUBLIC_STORAGE_FORCE_PATH_STYLE: "true",
            },
            createClient,
            getSignedUrl,
        });

        expect(createClient).not.toHaveBeenCalled();
        await configuredStorage.deleteObjects(["avatars/user-1/old.jpg"]);

        expect(createClient).toHaveBeenCalledTimes(1);
        expect(createClient).toHaveBeenCalledWith({
            region: "auto",
            endpoint: "https://account-id.r2.cloudflarestorage.com",
            forcePathStyle: true,
            requestChecksumCalculation: "WHEN_REQUIRED",
            responseChecksumValidation: "WHEN_REQUIRED",
            credentials: {
                accessKeyId: "test-access-key",
                secretAccessKey: "test-secret-key",
            },
        });
        expect(client.send).toHaveBeenCalledTimes(1);
    });

    it("should deduplicate and delete public objects", async () => {
        const deleted = await storage.deleteObjects([
            "avatars/user-1/old.jpg",
            "/avatars/user-1/old.jpg",
            "restaurants/r-1/logo.png",
        ]);

        expect(client.send).toHaveBeenCalledTimes(2);
        expect(client.send.mock.calls[0][0]).toBeInstanceOf(DeleteObjectCommand);
        expect(client.send.mock.calls[0][0].input).toEqual({
            Bucket: "public-test-bucket",
            Key: "avatars/user-1/old.jpg",
        });
        expect(deleted).toEqual({ deletedCount: 2 });
    });

    it("should validate upload, key, URL, and delete inputs", async () => {
        await expect(
            storage.createImageUploadUrl({
                key: "avatars/user-1/photo.gif",
                contentType: "image/gif",
                sizeBytes: 1024,
            })
        ).rejects.toThrow("Unsupported public image type");

        await expect(
            storage.createImageUploadUrl({
                key: "avatars/user-1/photo.jpg",
                contentType: "image/jpeg",
                sizeBytes: 5 * 1024 * 1024 + 1,
            })
        ).rejects.toThrow("Public image size is invalid");

        await expect(
            storage.createImageUploadUrl({
                key: "../secret.jpg",
                contentType: "image/jpeg",
                sizeBytes: 1024,
            })
        ).rejects.toThrow("Public object key is invalid");

        await expect(storage.deleteObjects("avatars/user-1/photo.jpg")).rejects.toThrow(
            "Public object keys must be an array"
        );

        const missingBucket = createPublicStorage({
            bucketName: "",
            publicBaseUrl: "https://media.example.test/assets",
            client,
            getSignedUrl,
        });
        await expect(
            missingBucket.createImageUploadUrl({
                key: "avatars/user-1/photo.jpg",
                contentType: "image/jpeg",
                sizeBytes: 1024,
            })
        ).rejects.toThrow("PUBLIC_STORAGE_BUCKET is not configured");

        const missingUrl = createPublicStorage({
            bucketName: "public-test-bucket",
            publicBaseUrl: "",
            client,
            getSignedUrl,
        });
        expect(() => missingUrl.buildPublicUrl("avatars/user-1/photo.jpg")).toThrow(
            "PUBLIC_STORAGE_URL is not configured"
        );
        expect(missingUrl.keyFromPublicUrl("https://media.example.test/assets/x.jpg")).toBeNull();
    });

    it("should build unique keys for supported image types under a safe prefix", () => {
        const jpegKey = buildPublicImageKey({
            prefix: "/avatars//user-1/",
            contentType: "image/jpeg",
        });
        const pngKey = buildPublicImageKey({
            prefix: "restaurants/r-1/logo",
            contentType: "image/png",
        });
        const webpKey = buildPublicImageKey({
            prefix: "restaurants/r-1/menu-items",
            contentType: "image/webp",
        });

        expect(jpegKey).toMatch(/^avatars\/user-1\/[0-9a-f-]+\.jpg$/);
        expect(pngKey).toMatch(/^restaurants\/r-1\/logo\/[0-9a-f-]+\.png$/);
        expect(webpKey).toMatch(/^restaurants\/r-1\/menu-items\/[0-9a-f-]+\.webp$/);
        expect(jpegKey).not.toBe(
            buildPublicImageKey({ prefix: "avatars/user-1", contentType: "image/jpeg" })
        );
        expect(() => buildPublicImageKey({
            prefix: "avatars/user-1",
            contentType: "image/gif",
        })).toThrow("Unsupported public image type");
    });

    it("should delete only managed public objects and ignore cleanup failures", async () => {
        const cleanupStorage = {
            keyFromPublicUrl: jest.fn(url =>
                url.startsWith("https://media.example.test/") ? url.split("/").pop() : null
            ),
            deleteObjects: jest.fn().mockResolvedValue({ deletedCount: 2 }),
        };

        await removePublicImages([
            "https://media.example.test/avatars/user-1/old.jpg",
            "https://external.example.test/avatar.png",
        ], cleanupStorage);

        expect(cleanupStorage.deleteObjects).toHaveBeenCalledWith(["old.jpg"]);

        cleanupStorage.deleteObjects.mockRejectedValue(new Error("storage offline"));
        await expect(
            removePublicImages([
                "https://media.example.test/avatars/user-1/old.jpg",
            ], cleanupStorage)
        ).resolves.toBeUndefined();

        cleanupStorage.deleteObjects.mockClear();
        await removePublicImages(
            ["https://external.example.test/avatar.png"],
            cleanupStorage
        );
        expect(cleanupStorage.deleteObjects).not.toHaveBeenCalled();
    });
});
