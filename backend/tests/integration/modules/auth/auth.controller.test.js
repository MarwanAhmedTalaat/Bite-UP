
const authController = require("../../../../src/modules/auth/auth.controller");
const authService = require("../../../../src/modules/auth/auth.service");
const csrf = require("../../../../src/core/utils/csrf");

jest.mock("../../../../src/modules/auth/auth.service");
jest.mock("../../../../src/core/utils/csrf");

describe("Auth Controller", () => {
    let req;
    let res;
    let next;

    beforeEach(() => {
        jest.clearAllMocks();

        req = {
            body: {},
            ip: "127.0.0.1",
            get: jest.fn(),
        };

        res = {
            status: jest.fn().mockReturnThis(),
            json: jest.fn().mockReturnThis(),
            cookie: jest.fn().mockReturnThis(),
            clearCookie: jest.fn().mockReturnThis(),
        };

        next = jest.fn();
    });

    describe("register", () => {
        it("should register a customer and return 201", async () => {
            const registerData = {
                firstName: "Marwan",
                lastName: "Ahmed",
                email: "marwan@example.com",
                phone: "+201012345678",
                password: "Password123",
            };

            const result = {
                user: {
                    id: "user-123",
                    firstName: "Marwan",
                    lastName: "Ahmed",
                    role: "customer",
                },
                accessToken: "access-token",
            };

            req.body = registerData;
            authService.register.mockResolvedValue(result);

            await authController.register(req, res, next);

            expect(authService.register).toHaveBeenCalledWith(registerData);
            expect(res.status).toHaveBeenCalledWith(201);
            expect(res.json).toHaveBeenCalledWith({
                success: true,
                data: result,
            });
        });

        it("should pass service errors to the error handler", async () => {
            const error = new Error("Registration failed");

            authService.register.mockRejectedValue(error);

            await authController.register(req, res, next);

            expect(next).toHaveBeenCalledWith(error);
        });
    });

    describe("login", () => {
        const loginData = {
            identifier: "marwan@example.com",
            password: "Password123",
        };

        const loginResult = {
            user: {
                id: "user-123",
                firstName: "Marwan",
                lastName: "Ahmed",
                role: "customer",
            },
            accessToken: "access-token",
            refreshToken: "refresh-token",
        };

        beforeEach(() => {
            req.body = loginData;
            req.get.mockImplementation((header) => {
                const headers = {
                    "x-client-type": "web",
                    "user-agent": "Chrome",
                };

                return headers[header];
            });

            authService.login.mockResolvedValue(loginResult);
        });

        it("should login a web client and set refresh and CSRF cookies", async () => {
            csrf.generateCsrfToken.mockReturnValue("csrf-token");

            await authController.login(req, res, next);

            expect(authService.login).toHaveBeenCalledWith(
                loginData,
                "Chrome",
                "127.0.0.1"
            );

            expect(csrf.generateCsrfToken).toHaveBeenCalledWith(
                "refresh-token"
            );

            expect(res.cookie).toHaveBeenCalledTimes(2);

            expect(res.cookie).toHaveBeenNthCalledWith(
                1,
                "refreshToken",
                "refresh-token",
                expect.objectContaining({
                    httpOnly: true,
                    path: "/api/auth",
                    maxAge: 30 * 24 * 60 * 60 * 1000,
                })
            );

            expect(res.cookie).toHaveBeenNthCalledWith(
                2,
                "csrfToken",
                "csrf-token",
                expect.objectContaining({
                    httpOnly: false,
                    path: "/api/auth",
                    maxAge: 30 * 24 * 60 * 60 * 1000,
                })
            );

            expect(res.status).toHaveBeenCalledWith(200);

            expect(res.json).toHaveBeenCalledWith({
                success: true,
                data: {
                    accessToken: "access-token",
                    csrfToken: "csrf-token",
                },
            });
            expect(res.json.mock.calls[0][0].data).not.toHaveProperty("user");
            expect(res.json.mock.calls[0][0].data).not.toHaveProperty("role");
        });

        it("should return refresh token in JSON for a mobile client", async () => {
            req.get.mockImplementation((header) => {
                const headers = {
                    "x-client-type": "mobile",
                    "user-agent": "Android App",
                };

                return headers[header];
            });

            await authController.login(req, res, next);

            expect(csrf.generateCsrfToken).not.toHaveBeenCalled();
            expect(res.cookie).not.toHaveBeenCalled();

            expect(res.status).toHaveBeenCalledWith(200);

            expect(res.json).toHaveBeenCalledWith({
                success: true,
                data: {
                    accessToken: "access-token",
                    refreshToken: "refresh-token",
                },
            });
            expect(res.json.mock.calls[0][0].data).not.toHaveProperty("user");
            expect(res.json.mock.calls[0][0].data).not.toHaveProperty("role");
        });

        it("should use Unknown device when user-agent is missing", async () => {
            req.get.mockImplementation((header) => {
                if (header === "x-client-type") return "mobile";
                return undefined;
            });

            await authController.login(req, res, next);

            expect(authService.login).toHaveBeenCalledWith(
                loginData,
                "Unknown device",
                "127.0.0.1"
            );
        });

        it("should pass service errors to the error handler", async () => {
            const error = new Error("Invalid credentials");

            authService.login.mockRejectedValue(error);

            await authController.login(req, res, next);

            expect(next).toHaveBeenCalledWith(error);
        });
    });

    describe("googleLogin", () => {
        it("should authenticate a web client with Google and set cookies", async () => {
            req.body = { idToken: "google-id-token" };
            req.get.mockImplementation((header) => {
                const headers = {
                    "x-client-type": "web",
                    "user-agent": "Chrome",
                };

                return headers[header];
            });
            authService.googleLogin.mockResolvedValue({
                user: { id: "user-123", role: "customer" },
                accessToken: "access-token",
                refreshToken: "refresh-token",
            });
            csrf.generateCsrfToken.mockReturnValue("csrf-token");

            await authController.googleLogin(req, res, next);

            expect(authService.googleLogin).toHaveBeenCalledWith(
                "google-id-token",
                "Chrome",
                "127.0.0.1"
            );
            expect(res.cookie).toHaveBeenCalledTimes(2);
            expect(res.status).toHaveBeenCalledWith(200);
            expect(res.json).toHaveBeenCalledWith({
                success: true,
                data: {
                    accessToken: "access-token",
                    csrfToken: "csrf-token",
                },
            });
            expect(res.json.mock.calls[0][0].data).not.toHaveProperty("user");
        });

        it("should pass Google authentication errors to the error handler", async () => {
            const error = new Error("Google authentication failed");
            authService.googleLogin.mockRejectedValue(error);

            await authController.googleLogin(req, res, next);

            expect(next).toHaveBeenCalledWith(error);
        });
    });

    describe("refresh", () => {
        const refreshResult = {
            user: { id: "user-123", role: "customer" },
            accessToken: "access-token",
            refreshToken: "rotated-refresh-token",
        };

        it("should read and rotate the web refresh cookie", async () => {
            req.cookies = { refreshToken: "cookie-refresh-token" };
            req.get.mockReturnValue("web");
            authService.refresh.mockResolvedValue(refreshResult);
            csrf.generateCsrfToken.mockReturnValue("csrf-token");

            await authController.refresh(req, res, next);

            expect(authService.refresh).toHaveBeenCalledWith(
                "cookie-refresh-token"
            );
            expect(res.cookie).toHaveBeenCalledTimes(2);
            expect(res.status).toHaveBeenCalledWith(200);
            expect(res.json).toHaveBeenCalledWith({
                success: true,
                data: {
                    accessToken: "access-token",
                    csrfToken: "csrf-token",
                },
            });
            expect(res.json.mock.calls[0][0].data).not.toHaveProperty("user");
        });

        it("should read and return the mobile refresh token", async () => {
            req.body = { refreshToken: "body-refresh-token" };
            req.get.mockReturnValue("mobile");
            authService.refresh.mockResolvedValue(refreshResult);

            await authController.refresh(req, res, next);

            expect(authService.refresh).toHaveBeenCalledWith(
                "body-refresh-token"
            );
            expect(res.cookie).not.toHaveBeenCalled();
            expect(res.json).toHaveBeenCalledWith({
                success: true,
                data: {
                    accessToken: "access-token",
                    refreshToken: "rotated-refresh-token",
                },
            });
            expect(res.json.mock.calls[0][0].data).not.toHaveProperty("user");
        });

        it("should pass refresh errors to the error handler", async () => {
            const error = new Error("Refresh failed");
            req.get.mockReturnValue("mobile");
            authService.refresh.mockRejectedValue(error);

            await authController.refresh(req, res, next);

            expect(next).toHaveBeenCalledWith(error);
        });
    });

    describe("logout", () => {
        it("should revoke the refresh cookie session and clear auth cookies", async () => {
            req.cookies = { refreshToken: "cookie-refresh-token" };
            authService.logout.mockResolvedValue({
                message: "Logged out successfully",
            });

            await authController.logout(req, res, next);

            expect(authService.logout).toHaveBeenCalledWith(
                "cookie-refresh-token"
            );
            expect(res.clearCookie).toHaveBeenCalledTimes(2);
            expect(res.clearCookie).toHaveBeenNthCalledWith(
                1,
                "refreshToken",
                expect.objectContaining({
                    httpOnly: true,
                    path: "/api/auth",
                })
            );
            expect(res.clearCookie).toHaveBeenNthCalledWith(
                2,
                "csrfToken",
                expect.objectContaining({
                    httpOnly: false,
                    path: "/api/auth",
                })
            );
            expect(res.status).toHaveBeenCalledWith(200);
            expect(res.json).toHaveBeenCalledWith({
                success: true,
                data: { message: "Logged out successfully" },
            });
        });

        it("should still clear cookies when no refresh cookie exists", async () => {
            req.cookies = {};

            await authController.logout(req, res, next);

            expect(authService.logout).not.toHaveBeenCalled();
            expect(res.clearCookie).toHaveBeenCalledTimes(2);
            expect(res.status).toHaveBeenCalledWith(200);
        });

        it("should pass logout errors to the error handler", async () => {
            const error = new Error("Logout failed");
            req.cookies = { refreshToken: "cookie-refresh-token" };
            authService.logout.mockRejectedValue(error);

            await authController.logout(req, res, next);

            expect(next).toHaveBeenCalledWith(error);
        });
    });

    describe("password reset endpoints", () => {
        it("should return the generic forgot-password result", async () => {
            req.body = { email: "customer@example.test" };
            const result = {
                message: "If an account exists, a reset code has been sent.",
            };
            authService.forgotPassword.mockResolvedValue(result);

            await authController.forgotPassword(req, res, next);

            expect(authService.forgotPassword).toHaveBeenCalledWith(
                "customer@example.test"
            );
            expect(res.status).toHaveBeenCalledWith(200);
            expect(res.json).toHaveBeenCalledWith({
                success: true,
                data: result,
            });
        });

        it("should verify a reset OTP", async () => {
            req.body = {
                email: "customer@example.test",
                otp: "A1B2C3",
            };
            const result = { message: "Reset code verified successfully" };
            authService.verifyResetOtp.mockResolvedValue(result);

            await authController.verifyResetOtp(req, res, next);

            expect(authService.verifyResetOtp).toHaveBeenCalledWith(
                "customer@example.test",
                "A1B2C3"
            );
            expect(res.status).toHaveBeenCalledWith(200);
            expect(res.json).toHaveBeenCalledWith({
                success: true,
                data: result,
            });
        });

        it("should reset the password", async () => {
            req.body = {
                email: "customer@example.test",
                otp: "A1B2C3",
                newPassword: "NewPassword123",
            };
            const result = { message: "Password reset successfully" };
            authService.resetPassword.mockResolvedValue(result);

            await authController.resetPassword(req, res, next);

            expect(authService.resetPassword).toHaveBeenCalledWith(
                "customer@example.test",
                "A1B2C3",
                "NewPassword123"
            );
            expect(res.status).toHaveBeenCalledWith(200);
            expect(res.json).toHaveBeenCalledWith({
                success: true,
                data: result,
            });
        });

        it("should pass password-reset errors to the error handler", async () => {
            const error = new Error("Password reset failed");
            authService.verifyResetOtp.mockRejectedValue(error);

            await authController.verifyResetOtp(req, res, next);

            expect(next).toHaveBeenCalledWith(error);
        });
    });
});
