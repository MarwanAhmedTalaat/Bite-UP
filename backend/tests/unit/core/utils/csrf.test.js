
const crypto = require("crypto");

describe("CSRF Utility", () => {
    let csrf;
    const originalSecret = process.env.CSRF_SECRET_KEY;

    beforeEach(() => {
        jest.resetModules();
        process.env.CSRF_SECRET_KEY = "test-csrf-secret";
        csrf = require("../../../../src/core/utils/csrf");
    });

    afterAll(() => {
        if (originalSecret === undefined) {
            delete process.env.CSRF_SECRET_KEY;
        } else {
            process.env.CSRF_SECRET_KEY = originalSecret;
        }
    });

    describe("generateCsrfToken", () => {
        it("should generate a deterministic HMAC token", () => {
            const refreshToken = "refresh-token";

            const token1 = csrf.generateCsrfToken(refreshToken);
            const token2 = csrf.generateCsrfToken(refreshToken);

            expect(token1).toBe(token2);
        });

        it("should generate different tokens for different refresh tokens", () => {
            const token1 = csrf.generateCsrfToken("refresh-token-1");
            const token2 = csrf.generateCsrfToken("refresh-token-2");

            expect(token1).not.toBe(token2);
        });

        it("should generate different tokens when the secret changes", () => {
            const token1 = csrf.generateCsrfToken("refresh-token");

            process.env.CSRF_SECRET_KEY = "another-secret";

            jest.resetModules();
            csrf = require("../../../../src/core/utils/csrf");

            const token2 = csrf.generateCsrfToken("refresh-token");

            expect(token1).not.toBe(token2);
        });

        it("should generate a SHA-256 HMAC hex digest", () => {
            const refreshToken = "refresh-token";

            const expectedToken = crypto
                .createHmac("sha256", "test-csrf-secret")
                .update(refreshToken)
                .digest("hex");

            expect(csrf.generateCsrfToken(refreshToken)).toBe(expectedToken);
        });
    });

    describe("safeCompare", () => {
        it("should return true for identical strings", () => {
            expect(csrf.safeCompare("token-123", "token-123")).toBe(true);
        });

        it("should return false for different strings", () => {
            expect(csrf.safeCompare("token-123", "token-456")).toBe(false);
        });

        it("should return false when the first value is not a string", () => {
            expect(csrf.safeCompare(null, "token")).toBe(false);
            expect(csrf.safeCompare(123, "token")).toBe(false);
        });

        it("should return false when the second value is not a string", () => {
            expect(csrf.safeCompare("token", null)).toBe(false);
            expect(csrf.safeCompare("token", 123)).toBe(false);
        });

        it("should return false for strings with different lengths", () => {
            expect(csrf.safeCompare("short", "longer-token")).toBe(false);
        });

        it("should return true for empty strings", () => {
            expect(csrf.safeCompare("", "")).toBe(true);
        });
    });
});
