const {
    createPrivateStorage,
} = require("../../../../src/core/storage/privateStorage");
const {
    DeleteObjectCommand,
    GetObjectCommand,
    HeadObjectCommand,
    PutObjectCommand,
} = require("@aws-sdk/client-s3");

describe("Private Storage", () => {
    let client;
    let getSignedUrl;
    let storage;

    beforeEach(() => {
        client = { send: jest.fn().mockResolvedValue({}) };
        getSignedUrl = jest.fn().mockResolvedValue("https://s3.example.test/signed");
        storage = createPrivateStorage({
            bucketName: "private-test-bucket",
            client,
            getSignedUrl,
        });
    });

    it("should create a short-lived private upload URL with required headers", async () => {
        const result = await storage.createUploadUrl({
            key: "restaurant-applications/draft-1/document-1",
            contentType: "application/pdf",
            contentLength: 1024,
        });

        const command = getSignedUrl.mock.calls[0][1];
        expect(command).toBeInstanceOf(PutObjectCommand);
        expect(command.input).toMatchObject({
            Bucket: "private-test-bucket",
            Key: "restaurant-applications/draft-1/document-1",
            ContentType: "application/pdf",
            ContentLength: 1024,
            CacheControl: "private, no-store",
            IfNoneMatch: "*",
        });
        expect(command.input.ServerSideEncryption).toBeUndefined();
        expect(getSignedUrl).toHaveBeenCalledWith(
            client,
            command,
            { expiresIn: 300 }
        );
        expect(result).toEqual({
            url: "https://s3.example.test/signed",
            expiresIn: 300,
            headers: {
                "Content-Type": "application/pdf",
                "Content-Length": "1024",
                "If-None-Match": "*",
            },
        });
    });

    it("should create an attachment URL for private admin downloads", async () => {
        await storage.createDownloadUrl(
            "restaurant-applications/app-1/document-1",
            "license.pdf"
        );

        const command = getSignedUrl.mock.calls[0][1];
        expect(command).toBeInstanceOf(GetObjectCommand);
        expect(command.input).toMatchObject({
            Bucket: "private-test-bucket",
            Key: "restaurant-applications/app-1/document-1",
            ResponseContentDisposition: 'attachment; filename="license.pdf"',
        });
        expect(getSignedUrl).toHaveBeenCalledWith(
            client,
            command,
            { expiresIn: 60 }
        );
    });

    it("should create presigned URLs for a custom S3-compatible endpoint with virtual-hosted style", async () => {
        const compatibleStorage = createPrivateStorage({
            env: {
                STORAGE_ENDPOINT: "https://account-id.r2.cloudflarestorage.com",
                STORAGE_BUCKET: "private-test-bucket",
                STORAGE_ACCESS_KEY_ID: "test-access-key",
                STORAGE_SECRET_ACCESS_KEY: "test-secret-key",
            },
        });

        const upload = await compatibleStorage.createUploadUrl({
            key: "restaurant-applications/draft-1/document-1",
            contentType: "application/pdf",
            contentLength: 1024,
        });
        const download = await compatibleStorage.createDownloadUrl(
            "restaurant-applications/app-1/document-1",
            "license.pdf"
        );

        const uploadUrl = new URL(upload.url);
        expect(uploadUrl.protocol).toBe("https:");
        expect(uploadUrl.hostname).toBe(
            "private-test-bucket.account-id.r2.cloudflarestorage.com"
        );
        expect(uploadUrl.pathname).toBe(
            "/restaurant-applications/draft-1/document-1"
        );
        expect(uploadUrl.searchParams.get("X-Amz-Expires")).toBe("300");
        expect(uploadUrl.searchParams.get("X-Amz-Credential")).toContain(
            "/auto/s3/aws4_request"
        );
        expect(upload.url).not.toContain("server-side-encryption");
        expect(upload.expiresIn).toBe(300);

        const downloadUrl = new URL(download);
        expect(downloadUrl.hostname).toBe(
            "private-test-bucket.account-id.r2.cloudflarestorage.com"
        );
        expect(downloadUrl.searchParams.get("X-Amz-Expires")).toBe("60");
        expect(downloadUrl.searchParams.get("response-content-disposition")).toBe(
            'attachment; filename="license.pdf"'
        );
    });

    it("should honor STORAGE_FORCE_PATH_STYLE for S3-compatible endpoints", async () => {
        const compatibleStorage = createPrivateStorage({
            env: {
                STORAGE_ENDPOINT: "https://objectstorage.example.test",
                STORAGE_BUCKET: "private-test-bucket",
                STORAGE_REGION: "us-ashburn-1",
                STORAGE_ACCESS_KEY_ID: "test-access-key",
                STORAGE_SECRET_ACCESS_KEY: "test-secret-key",
                STORAGE_FORCE_PATH_STYLE: "true",
            },
        });

        const upload = await compatibleStorage.createUploadUrl({
            key: "restaurant-applications/draft-1/document-1",
            contentType: "application/pdf",
            contentLength: 1024,
        });

        const uploadUrl = new URL(upload.url);
        expect(uploadUrl.hostname).toBe("objectstorage.example.test");
        expect(uploadUrl.pathname).toBe(
            "/private-test-bucket/restaurant-applications/draft-1/document-1"
        );
        expect(uploadUrl.searchParams.get("X-Amz-Credential")).toContain(
            "/us-ashburn-1/s3/aws4_request"
        );
    });

    it("should create the S3 client lazily from environment configuration", async () => {
        const createClient = jest.fn(() => client);

        const configuredStorage = createPrivateStorage({
            env: {
                STORAGE_ENDPOINT: "https://account-id.r2.cloudflarestorage.com",
                STORAGE_BUCKET: "private-test-bucket",
                STORAGE_ACCESS_KEY_ID: "test-access-key",
                STORAGE_SECRET_ACCESS_KEY: "test-secret-key",
                STORAGE_FORCE_PATH_STYLE: "true",
            },
            createClient,
            getSignedUrl,
        });

        expect(createClient).not.toHaveBeenCalled();
        await configuredStorage.headObject("restaurant-applications/app-1/document-1");

        expect(createClient).toHaveBeenCalledTimes(1);
        expect(createClient).toHaveBeenCalledWith({
            region: "auto",
            endpoint: "https://account-id.r2.cloudflarestorage.com",
            forcePathStyle: true,
            credentials: {
                accessKeyId: "test-access-key",
                secretAccessKey: "test-secret-key",
            },
        });
        expect(client.send).toHaveBeenCalledTimes(1);
    });

    it("should inspect, read, and delete private objects through the injected client", async () => {
        client.send.mockResolvedValue({
            Body: {
                transformToByteArray: async () => Uint8Array.from([0x25, 0x50, 0x44, 0x46]),
            },
        });

        await storage.headObject("restaurant-applications/app-1/document-1");
        const prefix = await storage.getObjectPrefix(
            "restaurant-applications/app-1/document-1",
            4
        );
        const deleted = await storage.deleteObjects([
            "restaurant-applications/app-1/document-1",
            "restaurant-applications/app-1/document-2",
            "restaurant-applications/app-1/document-1",
        ]);

        expect(client.send.mock.calls[0][0]).toBeInstanceOf(HeadObjectCommand);
        expect(client.send.mock.calls[1][0]).toBeInstanceOf(GetObjectCommand);
        expect(client.send.mock.calls[1][0].input.Range).toBe("bytes=0-3");
        expect(prefix).toEqual(Buffer.from([0x25, 0x50, 0x44, 0x46]));
        expect(client.send.mock.calls[2][0]).toBeInstanceOf(DeleteObjectCommand);
        expect(client.send.mock.calls[3][0]).toBeInstanceOf(DeleteObjectCommand);
        expect(client.send).toHaveBeenCalledTimes(4);
        expect(deleted).toEqual({ deletedCount: 2 });
    });

    it("should reject missing bucket configuration and empty object keys", async () => {
        const unconfiguredStorage = createPrivateStorage({
            bucketName: "",
            client,
            getSignedUrl,
        });

        await expect(
            unconfiguredStorage.createUploadUrl({
                key: "document",
                contentType: "application/pdf",
            })
        ).rejects.toThrow("STORAGE_BUCKET is not configured");
        await expect(
            storage.createDownloadUrl("", "document.pdf")
        ).rejects.toThrow("S3 object key is required");
    });

    it("should validate upload, prefix, and delete inputs", async () => {
        await expect(
            storage.createUploadUrl({
                key: "document",
                contentType: "application/pdf",
                contentLength: 0,
            })
        ).rejects.toThrow("S3 content length is required");

        await expect(
            storage.createUploadUrl({
                key: "document",
                contentLength: 10,
            })
        ).rejects.toThrow("S3 content type is required");

        await expect(
            storage.getObjectPrefix("document", 1025)
        ).rejects.toThrow("S3 object prefix length is invalid");

        await expect(
            storage.getObjectPrefix("document", 0)
        ).rejects.toThrow("S3 object prefix length is invalid");

        await expect(
            storage.deleteObjects("document")
        ).rejects.toThrow("S3 object keys must be an array");

        await expect(
            storage.deleteObjects(["", "document"])
        ).rejects.toThrow("S3 object key is required");
    });

    it("should reject unreadable object bodies and surface client errors", async () => {
        client.send.mockResolvedValueOnce({});
        await expect(
            storage.getObjectPrefix("document")
        ).rejects.toThrow("S3 object body cannot be read");

        const failure = new Error("provider unavailable");
        client.send.mockRejectedValueOnce(failure);
        await expect(
            storage.headObject("document")
        ).rejects.toBe(failure);
    });

    it("should sanitize attachment filenames and enforce a minimum prefix length", async () => {
        await storage.createDownloadUrl(
            "restaurant-applications/app-1/document-1",
            "bad\r\n\"name\".pdf"
        );

        expect(getSignedUrl.mock.calls[0][1].input.ResponseContentDisposition).toBe(
            'attachment; filename="bad___name_.pdf"'
        );

        await expect(
            storage.getObjectPrefix("document", 1.5)
        ).rejects.toThrow("S3 object prefix length is invalid");
    });
});
