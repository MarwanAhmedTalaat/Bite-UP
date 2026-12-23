
const express = require("express");
const request = require("supertest");

const authRoutes = require("../../../../src/modules/auth/auth.routes");
const authService = require("../../../../src/modules/auth/auth.service");
const csrf = require("../../../../src/core/utils/csrf");
const GlobalError = require("../../../../src/core/middleware/GlobalError");

jest.mock("../../../../src/modules/auth/auth.service");

const app = express();

app.use(express.json());
app.use("/api/auth", authRoutes);

app.use((req, res) => {
    res.status(404).json({
        success: false,
        message: "Route not found",
    });
});

app.use(GlobalError);

describe("Auth Routes", () => {
    beforeEach(() => {
        jest.clearAllMocks();

        process.env.NODE_ENV = "test";
        process.env.COOKIE_SAME_SITE = "lax";
        process.env.CSRF_SECRET_KEY = "test-csrf-secret";
    });

    describe("POST /api/auth/register", () => {
        const registerData = {
            firstName: "Marwan",
            lastName: "Ahmed",
            email: "marwan@example.com",
            phone: "+201012345678",
            password: "Password123",
        };

        it("should register a customer successfully", async () => {
            const result = {
                user: {
                    id: "user-123",
                    firstName: "Marwan",
                    lastName: "Ahmed",
                    role: "customer",
                },
                accessToken: "access-token",
            };

            authService.register.mockResolvedValue(result);

            const response = await request(app)
                .post("/api/auth/register")
                .send(registerData);

            expect(response.status).toBe(201);
            expect(response.body).toEqual({
                success: true,
                data: result,
            });

            expect(authService.register).toHaveBeenCalledWith(registerData);
        });

        it("should reject invalid registration data", async () => {
            const invalidData = {
                ...registerData,
                email: "invalid-email",
            };

            const response = await request(app)
                .post("/api/auth/register")
                .send(invalidData);

            expect(response.status).toBe(400);
            expect(authService.register).not.toHaveBeenCalled();
        });

        it("should reject missing required fields", async () => {
            const response = await request(app)
                .post("/api/auth/register")
                .send({
                    email: registerData.email,
                    password: registerData.password,
                });

            expect(response.status).toBe(400);
            expect(authService.register).not.toHaveBeenCalled();
        });

        it("should reject unexpected fields", async () => {
            const response = await request(app)
                .post("/api/auth/register")
                .send({
                    ...registerData,
                    role: "admin",
                });

            expect(response.status).toBe(400);
            expect(authService.register).not.toHaveBeenCalled();
        });

        it("should forward service errors to the global error handler", async () => {
            authService.register.mockRejectedValue(
                new Error("Registration failed")
            );

            const response = await request(app)
                .post("/api/auth/register")
                .send(registerData);

            expect(response.status).toBe(500);
        });
    });

    describe("POST /api/auth/owner-activation/activate", () => {
        it("should activate an owner account through the service", async () => {
            const result = {
                message: "Owner account activated successfully",
            };
            authService.activateOwnerAccount.mockResolvedValue(result);

            const response = await request(app)
                .post("/api/auth/owner-activation/activate")
                .send({
                    token: "activation-token",
                    newPassword: "SecurePassword123",
                });

            expect(response.status).toBe(200);
            expect(response.body).toEqual({ success: true, data: result });
            expect(authService.activateOwnerAccount).toHaveBeenCalledWith(
                "activation-token",
                "SecurePassword123"
            );
        });

        it("should reject invalid activation payloads", async () => {
            const response = await request(app)
                .post("/api/auth/owner-activation/activate")
                .send({
                    token: "activation-token",
                    newPassword: "short",
                    role: "admin",
                });

            expect(response.status).toBe(400);
            expect(authService.activateOwnerAccount).not.toHaveBeenCalled();
        });
    });

    describe("POST /api/auth/owner-activation/resend", () => {
        it("should return the generic resend response", async () => {
            const result = {
                message: "If an owner account is awaiting activation, an email has been sent.",
            };
            authService.resendOwnerActivationToken.mockResolvedValue(result);

            const response = await request(app)
                .post("/api/auth/owner-activation/resend")
                .send({ email: "OWNER@example.com" });

            expect(response.status).toBe(200);
            expect(response.body).toEqual({ success: true, data: result });
            expect(authService.resendOwnerActivationToken).toHaveBeenCalledWith(
                "owner@example.com"
            );
        });
    });

    describe("POST /api/auth/logout", () => {
        it("should clear auth cookies and return success", async () => {
            const response = await request(app)
                .post("/api/auth/logout")
                .set("x-client-type", "web");

            expect(response.status).toBe(200);
            expect(response.body).toEqual({
                success: true,
                data: { message: "Logged out successfully" },
            });
            expect(response.headers["set-cookie"]).toEqual(
                expect.arrayContaining([
                    expect.stringContaining("refreshToken=;"),
                    expect.stringContaining("csrfToken=;"),
                ])
            );
            expect(authService.logout).not.toHaveBeenCalled();
        });
    });

    describe("POST /api/auth/login", () => {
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

        it("should login a web client and set authentication cookies", async () => {
            authService.login.mockResolvedValue(loginResult);

            const response = await request(app)
                .post("/api/auth/login")
                .set("x-client-type", "web")
                .set("user-agent", "Chrome")
                .send(loginData);

            const expectedCsrfToken = csrf.generateCsrfToken(
                "refresh-token"
            );

            expect(response.status).toBe(200);

            expect(response.body).toEqual({
                success: true,
                data: {
                    accessToken: "access-token",
                    csrfToken: expectedCsrfToken,
                },
            });
            expect(response.body.data).not.toHaveProperty("user");
            expect(response.body.data).not.toHaveProperty("role");

            const cookies = response.headers["set-cookie"];

            expect(cookies).toEqual(
                expect.arrayContaining([
                    expect.stringContaining("refreshToken=refresh-token"),
                    expect.stringContaining(`csrfToken=${expectedCsrfToken}`),
                ])
            );

            const refreshCookie = cookies.find(cookie =>
                cookie.startsWith("refreshToken=")
            );

            const csrfCookie = cookies.find(cookie =>
                cookie.startsWith("csrfToken=")
            );

            expect(refreshCookie).toContain("HttpOnly");
            expect(refreshCookie).toContain("Path=/api/auth");
            expect(csrfCookie).toContain("Path=/api/auth");
            expect(csrfCookie).not.toContain("HttpOnly");

            expect(authService.login).toHaveBeenCalledWith(
                loginData,
                "Chrome",
                expect.any(String)
            );
        });

        it("should login a mobile client and return refresh token in JSON", async () => {
            authService.login.mockResolvedValue(loginResult);

            const response = await request(app)
                .post("/api/auth/login")
                .set("x-client-type", "mobile")
                .set("user-agent", "Android App")
                .send(loginData);

            expect(response.status).toBe(200);

            expect(response.body).toEqual({
                success: true,
                data: {
                    accessToken: "access-token",
                    refreshToken: "refresh-token",
                },
            });
            expect(response.body.data).not.toHaveProperty("user");
            expect(response.body.data).not.toHaveProperty("role");

            expect(response.headers["set-cookie"]).toBeUndefined();

            expect(authService.login).toHaveBeenCalledWith(
                loginData,
                "Android App",
                expect.any(String)
            );
        });

        it("should reject invalid login data", async () => {
            const response = await request(app)
                .post("/api/auth/login")
                .send({
                    identifier: "",
                    password: "",
                });

            expect(response.status).toBe(400);
            expect(authService.login).not.toHaveBeenCalled();
        });

        it("should reject unexpected login fields", async () => {
            const response = await request(app)
                .post("/api/auth/login")
                .send({
                    ...loginData,
                    role: "admin",
                });

            expect(response.status).toBe(400);
            expect(authService.login).not.toHaveBeenCalled();
        });

        it("should forward service errors to the global error handler", async () => {
            authService.login.mockRejectedValue(
                new Error("Invalid credentials")
            );

            const response = await request(app)
                .post("/api/auth/login")
                .set("x-client-type", "mobile")
                .send(loginData);

            expect(response.status).toBe(500);
        });
    });
});
