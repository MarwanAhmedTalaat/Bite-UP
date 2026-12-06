const {
    createS3Storage,
} = require("../../../../src/core/storage/s3Storage");
const {
    DeleteObjectCommand,
    GetObjectCommand,
    HeadObjectCommand,
    PutObjectCommand,
} = require("@aws-sdk/client-s3");

describe("S3 Storage", () => {
    let client;
    let getSignedUrl;
    let storage;

    beforeEach(() => {
        client = { send: jest.fn().mockResolvedValue({}) };
        getSignedUrl = jest.fn().mockResolvedValue("https://s3.example.test/signed");
        storage = createS3Storage({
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
            ServerSideEncryption: "AES256",
            IfNoneMatch: "*",
        });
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
                "x-amz-server-side-encryption": "AES256",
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

    it("should inspect and delete private objects through the injected client", async () => {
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
        await storage.deleteObjects([
            "restaurant-applications/app-1/document-1",
            "restaurant-applications/app-1/document-2",
        ]);

        expect(client.send.mock.calls[0][0]).toBeInstanceOf(HeadObjectCommand);
        expect(client.send.mock.calls[1][0]).toBeInstanceOf(GetObjectCommand);
        expect(client.send.mock.calls[1][0].input.Range).toBe("bytes=0-3");
        expect(prefix).toEqual(Buffer.from([0x25, 0x50, 0x44, 0x46]));
        expect(client.send.mock.calls[2][0]).toBeInstanceOf(DeleteObjectCommand);
        expect(client.send.mock.calls[3][0]).toBeInstanceOf(DeleteObjectCommand);
    });

    it("should reject missing bucket configuration and empty object keys", async () => {
        const unconfiguredStorage = createS3Storage({
            bucketName: "",
            client,
            getSignedUrl,
        });

        await expect(
            unconfiguredStorage.createUploadUrl({
                key: "document",
                contentType: "application/pdf",
            })
        ).rejects.toThrow("S3_BUCKET_NAME is not configured");
        await expect(
            storage.createDownloadUrl("", "document.pdf")
        ).rejects.toThrow("S3 object key is required");
    });
});
