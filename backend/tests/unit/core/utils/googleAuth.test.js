const mockVerifyIdToken = jest.fn();

jest.mock("google-auth-library", () => ({
    OAuth2Client: jest.fn().mockImplementation(() => ({
        verifyIdToken: (...args) => mockVerifyIdToken(...args),
    })),
}));

const originalGoogleClientId = process.env.GOOGLE_CLIENT_ID;
const googleAuth = require("../../../../src/core/utils/googleAuth");

describe("Google Authentication Utility", () => {
    const validPayload = {
        sub: "google-user-id",
        email: "CUSTOMER@example.com",
        email_verified: true,
        given_name: "Customer",
        family_name: "Example",
        picture: "https://example.test/avatar.png",
    };

    beforeEach(() => {
        jest.clearAllMocks();
        process.env.GOOGLE_CLIENT_ID = "test-google-client-id";
        mockVerifyIdToken.mockResolvedValue({
            getPayload: () => validPayload,
        });
    });

    afterAll(() => {
        if (originalGoogleClientId === undefined) {
            delete process.env.GOOGLE_CLIENT_ID;
        } else {
            process.env.GOOGLE_CLIENT_ID = originalGoogleClientId;
        }
    });

    it("should verify against the configured audience and map the verified profile", async () => {
        await expect(
            googleAuth.verifyGoogleIdToken("valid-id-token")
        ).resolves.toEqual({
            googleId: "google-user-id",
            email: "customer@example.com",
            firstName: "Customer",
            lastName: "Example",
            avatar: "https://example.test/avatar.png",
        });

        expect(mockVerifyIdToken).toHaveBeenCalledWith({
            idToken: "valid-id-token",
            audience: "test-google-client-id",
        });
    });

    it("should reject when Google token verification fails", async () => {
        mockVerifyIdToken.mockRejectedValue(new Error("Invalid token"));

        await expect(
            googleAuth.verifyGoogleIdToken("invalid-id-token")
        ).rejects.toMatchObject({
            status: 401,
            message: "Invalid Google ID token",
        });
    });

    it.each([
        ["unverified email", { ...validPayload, email_verified: false }],
        ["missing subject", { ...validPayload, sub: undefined }],
        ["missing email", { ...validPayload, email: undefined }],
    ])("should reject a verified-token payload with %s", async (_case, payload) => {
        mockVerifyIdToken.mockResolvedValue({
            getPayload: () => payload,
        });

        await expect(
            googleAuth.verifyGoogleIdToken("valid-id-token")
        ).rejects.toMatchObject({
            status: 401,
            message: "Google account is not verified",
        });
    });

    it("should reject when Google authentication is not configured", async () => {
        delete process.env.GOOGLE_CLIENT_ID;

        await expect(
            googleAuth.verifyGoogleIdToken("valid-id-token")
        ).rejects.toMatchObject({
            status: 500,
            message: "Google authentication is not configured",
        });

        expect(mockVerifyIdToken).not.toHaveBeenCalled();
    });

    it("should use empty names and a default avatar when Google omits optional profile fields", async () => {
        mockVerifyIdToken.mockResolvedValue({
            getPayload: () => ({
                sub: "google-user-id",
                email: "customer@example.com",
                email_verified: true,
            }),
        });

        await expect(
            googleAuth.verifyGoogleIdToken("valid-id-token")
        ).resolves.toEqual({
            googleId: "google-user-id",
            email: "customer@example.com",
            firstName: "",
            lastName: "",
            avatar: "default-avatar.png",
        });
    });
});
