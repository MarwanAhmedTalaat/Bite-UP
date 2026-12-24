
process.env.CLIENT_ORIGINS = "http://localhost:5173";

const csrfProtection = require("../../../../src/core/middleware/csrfProtection");
const csrf = require("../../../../src/core/utils/csrf");

jest.mock("../../../../src/core/utils/csrf", () => ({
    generateCsrfToken: jest.fn(),
    safeCompare: jest.fn(),
}));

describe("CSRF Protection Middleware", () => {
    let req;
    let res;
    let next;

    const refreshToken = "refresh-token-123";
    const validCsrfToken = "valid-csrf-token";

    beforeEach(() => {
        jest.clearAllMocks();

        req = {
            cookies: {
                refreshToken,
                csrfToken: validCsrfToken,
            },
            get: jest.fn((header) => {
                const headers = {
                    origin: "http://localhost:5173",
                    "x-csrf-token": validCsrfToken,
                };

                return headers[header];
            }),
        };

        res = {};
        next = jest.fn();

        csrf.generateCsrfToken.mockReturnValue(validCsrfToken);

        csrf.safeCompare.mockImplementation(
            (value1, value2) => value1 === value2
        );
    });

    it("should allow request when CSRF tokens are valid", () => {
        csrfProtection(req, res, next);

        expect(csrf.generateCsrfToken).toHaveBeenCalledWith(
            refreshToken
        );

        expect(csrf.safeCompare).toHaveBeenCalledTimes(2);

        expect(next).toHaveBeenCalledWith();
    });

    it("should allow request without refresh cookie for mobile clients", () => {
        req.cookies = {};

        csrfProtection(req, res, next);

        expect(csrf.generateCsrfToken).not.toHaveBeenCalled();
        expect(next).toHaveBeenCalledWith();
    });

    it("should reject request when origin is missing", () => {
        req.get.mockImplementation((header) => {
            if (header === "origin") return undefined;
            if (header === "x-csrf-token") return validCsrfToken;
        });

        csrfProtection(req, res, next);

        expect(next).toHaveBeenCalledWith(
            expect.objectContaining({
                status: 403,
                message: "Invalid request origin",
            })
        );

        expect(csrf.generateCsrfToken).not.toHaveBeenCalled();
    });

    it("should reject request from an unauthorized origin", () => {
        req.get.mockImplementation((header) => {
            if (header === "origin") return "http://malicious.com";
            if (header === "x-csrf-token") return validCsrfToken;
        });

        csrfProtection(req, res, next);

        expect(next).toHaveBeenCalledWith(
            expect.objectContaining({
                status: 403,
                message: "Invalid request origin",
            })
        );

        expect(csrf.generateCsrfToken).not.toHaveBeenCalled();
    });

    it("should reject request when CSRF cookie is missing", () => {
        delete req.cookies.csrfToken;

        csrfProtection(req, res, next);

        expect(next).toHaveBeenCalledWith(
            expect.objectContaining({
                status: 403,
                message: "CSRF token is missing",
            })
        );
    });

    it("should reject request when CSRF header is missing", () => {
        req.get.mockImplementation((header) => {
            if (header === "origin") return "http://localhost:5173";
            return undefined;
        });

        csrfProtection(req, res, next);

        expect(next).toHaveBeenCalledWith(
            expect.objectContaining({
                status: 403,
                message: "CSRF token is missing",
            })
        );
    });

    it("should reject request when CSRF cookie is invalid", () => {
        req.cookies.csrfToken = "invalid-csrf-token";

        csrfProtection(req, res, next);

        expect(next).toHaveBeenCalledWith(
            expect.objectContaining({
                status: 403,
                message: "Invalid CSRF token",
            })
        );
    });

    it("should reject request when CSRF header is invalid", () => {
        req.get.mockImplementation((header) => {
            const headers = {
                origin: "http://localhost:5173",
                "x-csrf-token": "invalid-csrf-token",
            };

            return headers[header];
        });

        csrfProtection(req, res, next);

        expect(next).toHaveBeenCalledWith(
            expect.objectContaining({
                status: 403,
                message: "Invalid CSRF token",
            })
        );
    });

    it("should reject request when CSRF token does not match refresh token", () => {
        csrf.generateCsrfToken.mockReturnValue("another-token");

        csrfProtection(req, res, next);

        expect(next).toHaveBeenCalledWith(
            expect.objectContaining({
                status: 403,
                message: "Invalid CSRF token",
            })
        );
    });
});
