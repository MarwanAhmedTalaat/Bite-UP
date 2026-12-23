
const crypto = require("crypto");
const mongoose = require("mongoose");
const bcrypt = require("bcrypt");

const authService = require("../../../../src/modules/auth/auth.service");
const userRepo = require("../../../../src/modules/user/user.repository");
const userAuthRepo = require("../../../../src/modules/auth/userAuth.repository");
const restaurantRepo = require("../../../../src/modules/restaurant/restaurant.repository");
const sessionService = require("../../../../src/modules/session/session.service");
const token = require("../../../../src/core/utils/token");
const googleAuth = require("../../../../src/core/utils/googleAuth");
const authEmail = require("../../../../src/core/services/mailer");
const AppError = require("../../../../src/core/utils/AppError");

jest.mock("bcrypt");
jest.mock("../../../../src/modules/user/user.repository");
jest.mock("../../../../src/modules/auth/userAuth.repository");
jest.mock(
    "../../../../src/modules/restaurant/restaurant.repository",
    () => ({
        makeOwnerRestaurantsPublic: jest.fn(),
    }),
    { virtual: true }
);
jest.mock("../../../../src/modules/session/session.service");
jest.mock("../../../../src/core/utils/token");
jest.mock("../../../../src/core/utils/googleAuth");
jest.mock("../../../../src/core/services/mailer");

describe("Auth Service", () => {
    let mongoSession;

    const resetSecret = "test-reset-secret";
    const email = "marwan@example.com";
    const otp = "A1B2C3";

    const hashOtp = (value) => crypto
        .createHmac("sha256", resetSecret)
        .update(value.toUpperCase())
        .digest("hex");

    const registerData = {
        firstName: "Marwan",
        lastName: "Ahmed",
        email: "MARWAN@example.com",
        phone: "01012345678",
        password: "Password123",
    };

    const loginData = {
        identifier: "marwan@example.com",
        password: "Password123",
    };

    const createdUser = {
        _id: "user123",
        firstName: "Marwan",
        lastName: "Ahmed",
        avatar: null,
        role: "customer",
        accountStatus: "active",
        isDeleted: false,
    };

    const userAuthMock = {
        _id: "auth123",
        userId: "user123",
        email,
        phone: "+201012345678",
        passwordHash: "hashedPassword123",
    };

    const createdSessionMock = {
        _id: "session123",
        userId: "user123",
    };

    const resetUserAuth = (overrides = {}) => ({
        ...userAuthMock,
        resetOtpHash: hashOtp(otp),
        resetOtpExpiresAt: new Date(Date.now() + 5 * 60 * 1000),
        resetOtpAttempts: 0,
        resetOtpVerifiedAt: new Date(),
        ...overrides,
    });

    beforeEach(() => {
        jest.clearAllMocks();

        process.env.SALT = "10";
        process.env.RESET_OTP_SECRET = resetSecret;
        process.env.OWNER_ACTIVATION_URL = "https://biteup.example.test/activate-owner";

        mongoSession = {
            withTransaction: jest.fn(async (callback) => callback()),
            endSession: jest.fn().mockResolvedValue(undefined),
        };

        jest.spyOn(mongoose, "startSession")
            .mockResolvedValue(mongoSession);

        bcrypt.hash.mockResolvedValue("hashedPassword123");
        bcrypt.genSalt.mockResolvedValue("generatedSalt");
        bcrypt.compare.mockResolvedValue(true);

        userAuthRepo.getUserAuthByEmail.mockResolvedValue(null);
        userAuthRepo.getUserAuthByPhone.mockResolvedValue(null);
        userAuthRepo.getUserAuthByIdentifier.mockResolvedValue(userAuthMock);
        userAuthRepo.getUserAuthByGoogleId.mockResolvedValue(null);
        userAuthRepo.getUserAuthByEmailForPasswordReset
            .mockResolvedValue(resetUserAuth());

        userAuthRepo.createUserAuth.mockResolvedValue({
            userId: createdUser._id,
        });

        userAuthRepo.updateUserAuth.mockResolvedValue(resetUserAuth());

        userRepo.createUser.mockResolvedValue(createdUser);
        userRepo.getUser.mockResolvedValue(createdUser);

        sessionService.createSession.mockResolvedValue({
            session: createdSessionMock,
            refreshToken: "refreshToken123",
        });

        sessionService.rotateRefreshToken.mockResolvedValue({
            session: createdSessionMock,
            refreshToken: "newRefreshToken123",
        });

        sessionService.revokeAllSessions.mockResolvedValue({
            acknowledged: true,
            modifiedCount: 2,
        });

        token.generateAccessToken.mockReturnValue("accessToken123");
        token.hashToken.mockImplementation(value =>
            crypto.createHash("sha256").update(value).digest("hex")
        );
        googleAuth.verifyGoogleIdToken.mockResolvedValue({
            googleId: "google123",
            email,
            firstName: "Marwan",
            lastName: "Ahmed",
            avatar: "avatar.png",
        });

        authEmail.sendMail.mockResolvedValue(undefined);
    });

    afterEach(() => {
        jest.restoreAllMocks();
    });

    describe("register", () => {
        it("should register a customer successfully", async () => {
            const result = await authService.register(registerData);

            expect(userRepo.createUser).toHaveBeenCalledWith(
                {
                    firstName: "Marwan",
                    lastName: "Ahmed",
                    role: "customer",
                    accountStatus: "active",
                },
                mongoSession
            );

            expect(userAuthRepo.createUserAuth).toHaveBeenCalledWith(
                expect.objectContaining({
                    userId: createdUser._id,
                    email,
                    phone: "+201012345678",
                    passwordHash: "hashedPassword123",
                }),
                mongoSession
            );

            expect(result).toEqual({
                message: "Account created successfully",
            });
        });

        it("should normalize email before saving", async () => {
            await authService.register(registerData);

            expect(userAuthRepo.createUserAuth).toHaveBeenCalledWith(
                expect.objectContaining({ email }),
                mongoSession
            );
        });

        it("should normalize Egyptian phone number", async () => {
            await authService.register(registerData);

            expect(userAuthRepo.createUserAuth).toHaveBeenCalledWith(
                expect.objectContaining({
                    phone: "+201012345678",
                }),
                mongoSession
            );
        });

        it("should hash password before saving", async () => {
            await authService.register(registerData);

            expect(bcrypt.genSalt).toHaveBeenCalledWith(10);
            expect(bcrypt.hash).toHaveBeenCalledWith(
                registerData.password,
                "generatedSalt"
            );
        });

        it("should reject existing email", async () => {
            userAuthRepo.getUserAuthByEmail.mockResolvedValue(userAuthMock);

            await expect(
                authService.register(registerData)
            ).rejects.toMatchObject({
                status: 400,
                message: "Account already exists",
            });

            expect(userRepo.createUser).not.toHaveBeenCalled();
        });

        it("should reject existing phone", async () => {
            userAuthRepo.getUserAuthByPhone.mockResolvedValue(userAuthMock);

            await expect(
                authService.register(registerData)
            ).rejects.toMatchObject({
                status: 400,
                message: "Account already exists",
            });

            expect(userRepo.createUser).not.toHaveBeenCalled();
        });

        it("should end MongoDB session after success", async () => {
            await authService.register(registerData);

            expect(mongoSession.endSession).toHaveBeenCalledTimes(1);
        });

        it("should end MongoDB session if transaction fails", async () => {
            userRepo.createUser.mockRejectedValue(
                new Error("User creation failed")
            );

            await expect(
                authService.register(registerData)
            ).rejects.toThrow("User creation failed");

            expect(mongoSession.endSession).toHaveBeenCalledTimes(1);
        });

        it("should handle duplicate key errors", async () => {
            const error = new Error("Duplicate key");
            error.code = 11000;

            userAuthRepo.createUserAuth.mockRejectedValue(error);

            await expect(
                authService.register(registerData)
            ).rejects.toMatchObject({
                status: 400,
                message: "Account already exists",
            });
        });
    });

    describe("login", () => {
        it("should login successfully using email", async () => {
            const result = await authService.login(
                loginData,
                "device",
                "127.0.0.1"
            );

            expect(userAuthRepo.getUserAuthByIdentifier)
                .toHaveBeenCalledWith(email);

            expect(bcrypt.compare).toHaveBeenCalledWith(
                loginData.password,
                userAuthMock.passwordHash
            );

            expect(sessionService.createSession).toHaveBeenCalledWith(
                createdUser._id,
                "device",
                "127.0.0.1"
            );

            expect(token.generateAccessToken).toHaveBeenCalledWith(
                createdUser._id,
                createdUser.role,
                createdSessionMock._id
            );

            expect(result).toEqual({
                accessToken: "accessToken123",
                refreshToken: "refreshToken123",
            });
            expect(result).not.toHaveProperty("user");
            expect(result).not.toHaveProperty("role");
        });

        it("should normalize email before searching", async () => {
            await authService.login({
                ...loginData,
                identifier: " MARWAN@EXAMPLE.COM ",
            });

            expect(userAuthRepo.getUserAuthByIdentifier)
                .toHaveBeenCalledWith(email);
        });

        it("should normalize Egyptian phone before searching", async () => {
            await authService.login({
                ...loginData,
                identifier: "01012345678",
            });

            expect(userAuthRepo.getUserAuthByIdentifier)
                .toHaveBeenCalledWith("+201012345678");
        });

        it("should preserve an already normalized Egyptian phone", async () => {
            await authService.login({
                ...loginData,
                identifier: "+201012345678",
            });

            expect(userAuthRepo.getUserAuthByIdentifier)
                .toHaveBeenCalledWith("+201012345678");
        });

        it("should reject if account does not exist", async () => {
            userAuthRepo.getUserAuthByIdentifier.mockResolvedValue(null);

            await expect(
                authService.login(loginData)
            ).rejects.toMatchObject({ status: 401 });

            expect(sessionService.createSession).not.toHaveBeenCalled();
        });

        it("should reject incorrect password", async () => {
            bcrypt.compare.mockResolvedValue(false);

            await expect(
                authService.login(loginData)
            ).rejects.toMatchObject({ status: 401 });

            expect(sessionService.createSession).not.toHaveBeenCalled();
        });

        it("should reject if user does not exist", async () => {
            userRepo.getUser.mockResolvedValue(null);

            await expect(
                authService.login(loginData)
            ).rejects.toMatchObject({ status: 403 });
        });

        it("should reject deleted accounts", async () => {
            userRepo.getUser.mockResolvedValue({
                ...createdUser,
                isDeleted: true,
            });

            await expect(
                authService.login(loginData)
            ).rejects.toMatchObject({ status: 403 });
        });

        it.each([
            "pending_activation",
            "pending_verification",
            "suspended",
            "blocked",
        ])("should reject account status %s", async (accountStatus) => {
            userRepo.getUser.mockResolvedValue({
                ...createdUser,
                accountStatus,
            });

            await expect(
                authService.login(loginData)
            ).rejects.toMatchObject({ status: 403 });
        });

        it("should return only tokens without user fields", async () => {
            const result = await authService.login(loginData);

            expect(Object.keys(result).sort()).toEqual([
                "accessToken",
                "refreshToken",
            ]);
            expect(JSON.stringify(result)).not.toMatch(
                /passwordHash|email|phone|role|firstName|lastName|avatar/
            );
        });

        it("should propagate session creation errors", async () => {
            sessionService.createSession.mockRejectedValue(
                new Error("Session creation failed")
            );

            await expect(
                authService.login(loginData)
            ).rejects.toThrow("Session creation failed");

            expect(token.generateAccessToken).not.toHaveBeenCalled();
        });
    });

    describe("googleLogin", () => {
        it("should create a new customer using Google", async () => {
            const result = await authService.googleLogin(
                "googleIdToken",
                "device",
                "127.0.0.1"
            );

            expect(googleAuth.verifyGoogleIdToken)
                .toHaveBeenCalledWith("googleIdToken");

            expect(userRepo.createUser).toHaveBeenCalledWith(
                expect.objectContaining({
                    firstName: "Marwan",
                    lastName: "Ahmed",
                    avatar: "avatar.png",
                    role: "customer",
                    accountStatus: "active",
                }),
                mongoSession
            );

            expect(userAuthRepo.createUserAuth).toHaveBeenCalledWith(
                expect.objectContaining({
                    userId: createdUser._id,
                    email,
                    googleId: "google123",
                }),
                mongoSession
            );

            expect(result).toEqual({
                accessToken: "accessToken123",
                refreshToken: "refreshToken123",
            });
            expect(result).not.toHaveProperty("user");
            expect(result).not.toHaveProperty("role");
        });

        it("should login using an existing Google account", async () => {
            userAuthRepo.getUserAuthByGoogleId.mockResolvedValue(userAuthMock);

            const result = await authService.googleLogin("googleIdToken");

            expect(userRepo.createUser).not.toHaveBeenCalled();
            expect(sessionService.createSession).toHaveBeenCalled();
            expect(result.accessToken).toBe("accessToken123");
        });

        it("should reject invalid Google token", async () => {
            googleAuth.verifyGoogleIdToken.mockRejectedValue(
                new AppError(401, "Invalid Google ID token")
            );

            await expect(
                authService.googleLogin("invalid")
            ).rejects.toMatchObject({ status: 401 });
        });

        it("should reject unverified Google email", async () => {
            googleAuth.verifyGoogleIdToken.mockRejectedValue(
                new AppError(401, "Google account is not verified")
            );

            await expect(
                authService.googleLogin("googleIdToken")
            ).rejects.toMatchObject({ status: 401 });
        });

        it("should reject existing email without auto-linking", async () => {
            userAuthRepo.getUserAuthByEmail.mockResolvedValue(userAuthMock);

            await expect(
                authService.googleLogin("googleIdToken")
            ).rejects.toMatchObject({ status: 409 });

            expect(userRepo.createUser).not.toHaveBeenCalled();
        });

        it("should convert duplicate-key errors during Google account creation", async () => {
            const duplicateError = new Error("Duplicate key");
            duplicateError.code = 11000;
            userAuthRepo.createUserAuth.mockRejectedValue(duplicateError);

            await expect(
                authService.googleLogin("googleIdToken")
            ).rejects.toMatchObject({
                status: 409,
                message: "Account already exists",
            });

            expect(mongoSession.endSession).toHaveBeenCalledTimes(1);
        });

        it("should propagate non-duplicate errors during Google account creation", async () => {
            const error = new Error("Google account creation failed");
            userRepo.createUser.mockRejectedValue(error);

            await expect(
                authService.googleLogin("googleIdToken")
            ).rejects.toBe(error);

            expect(mongoSession.endSession).toHaveBeenCalledTimes(1);
        });

        it("should reject inactive Google account", async () => {
            userAuthRepo.getUserAuthByGoogleId.mockResolvedValue(userAuthMock);
            userRepo.getUser.mockResolvedValue({
                ...createdUser,
                accountStatus: "suspended",
            });

            await expect(
                authService.googleLogin("googleIdToken")
            ).rejects.toMatchObject({ status: 403 });
        });
    });

    describe("refresh", () => {
        it("should reject when the refresh token is missing", async () => {
            await expect(authService.refresh()).rejects.toMatchObject({
                status: 401,
                message: "Refresh token is required",
            });

            expect(sessionService.rotateRefreshToken).not.toHaveBeenCalled();
        });

        it("should rotate refresh token and generate a new access token", async () => {
            const result = await authService.refresh("oldRefreshToken");

            expect(sessionService.rotateRefreshToken)
                .toHaveBeenCalledWith("oldRefreshToken");

            expect(userRepo.getUser).toHaveBeenCalledWith(
                createdSessionMock.userId
            );

            expect(token.generateAccessToken).toHaveBeenCalledWith(
                createdUser._id,
                createdUser.role,
                createdSessionMock._id
            );

            expect(result).toEqual({
                accessToken: "accessToken123",
                refreshToken: "newRefreshToken123",
            });
            expect(result).not.toHaveProperty("user");
            expect(result).not.toHaveProperty("role");
        });

        it("should reject if user is unavailable", async () => {
            userRepo.getUser.mockResolvedValue(null);

            await expect(
                authService.refresh("oldRefreshToken")
            ).rejects.toMatchObject({ status: 403 });
        });

        it.each([
            "pending_activation",
            "pending_verification",
            "suspended",
            "blocked",
        ])("should reject refresh for account status %s", async (accountStatus) => {
            userRepo.getUser.mockResolvedValue({
                ...createdUser,
                accountStatus,
            });

            await expect(
                authService.refresh("oldRefreshToken")
            ).rejects.toMatchObject({ status: 403 });

            expect(token.generateAccessToken).not.toHaveBeenCalled();
        });

        it("should not generate access token if refresh rotation fails", async () => {
            sessionService.rotateRefreshToken.mockRejectedValue(
                new Error("Invalid refresh token")
            );

            await expect(
                authService.refresh("oldRefreshToken")
            ).rejects.toThrow("Invalid refresh token");

            expect(token.generateAccessToken).not.toHaveBeenCalled();
        });
    });

    describe("logout", () => {
        it("should revoke the session from a valid refresh token", async () => {
            token.verifyRefreshToken.mockReturnValue({
                sub: createdUser._id,
                sid: createdSessionMock._id,
            });
            sessionService.revokeSession.mockResolvedValue({
                _id: createdSessionMock._id,
            });

            await expect(
                authService.logout("refreshToken123")
            ).resolves.toEqual({ message: "Logged out successfully" });

            expect(token.verifyRefreshToken).toHaveBeenCalledWith(
                "refreshToken123"
            );
            expect(sessionService.revokeSession).toHaveBeenCalledWith(
                createdSessionMock._id,
                createdUser._id
            );
        });

        it("should be a no-op without a refresh token", async () => {
            await expect(authService.logout()).resolves.toEqual({
                message: "Logged out successfully",
            });

            expect(token.verifyRefreshToken).not.toHaveBeenCalled();
            expect(sessionService.revokeSession).not.toHaveBeenCalled();
        });

        it("should ignore invalid tokens and session revocation errors", async () => {
            token.verifyRefreshToken.mockImplementation(() => {
                throw new Error("invalid token");
            });
            await expect(authService.logout("bad-token")).resolves.toEqual({
                message: "Logged out successfully",
            });
            expect(sessionService.revokeSession).not.toHaveBeenCalled();

            token.verifyRefreshToken.mockReturnValue({
                sub: createdUser._id,
                sid: createdSessionMock._id,
            });
            sessionService.revokeSession.mockRejectedValue(
                new AppError(404, "Active session not found")
            );
            await expect(authService.logout("stale-token")).resolves.toEqual({
                message: "Logged out successfully",
            });
        });
    });

    describe("owner activation", () => {
        it("should consume a hashed activation token, set the password and publish the owner's restaurants", async () => {
            const activationToken = "one-time-owner-token";
            const activationHash = token.hashToken(activationToken);
            const pendingAuth = {
                ...userAuthMock,
                activationTokenHash: activationHash,
                activationTokenExpiresAt: new Date(Date.now() + 60_000),
            };
            const activatedUser = {
                ...createdUser,
                role: "owner",
                accountStatus: "active",
            };

            userAuthRepo.getUserAuthByActivationToken.mockResolvedValue(pendingAuth);
            userAuthRepo.updateUserAuth.mockResolvedValue(pendingAuth);
            userRepo.updateUser.mockResolvedValue(activatedUser);
            restaurantRepo.makeOwnerRestaurantsPublic.mockResolvedValue({
                modifiedCount: 1,
            });

            await expect(
                authService.activateOwnerAccount(
                    activationToken,
                    "NewSecurePassword123"
                )
            ).resolves.toMatchObject({
                message: "Owner account activated successfully",
            });

            expect(userAuthRepo.getUserAuthByActivationToken).toHaveBeenCalledWith(
                activationHash,
                mongoSession
            );
            expect(userAuthRepo.updateUserAuth).toHaveBeenCalledWith(
                expect.objectContaining({
                    _id: pendingAuth._id,
                    activationTokenHash: activationHash,
                    activationTokenExpiresAt: { $gt: expect.any(Date) },
                }),
                expect.objectContaining({
                    $set: { passwordHash: "hashedPassword123" },
                    $unset: {
                        activationTokenHash: 1,
                        activationTokenExpiresAt: 1,
                    },
                }),
                mongoSession
            );
            expect(userRepo.updateUser).toHaveBeenCalledWith(
                {
                    _id: pendingAuth.userId,
                    role: "owner",
                    accountStatus: "pending_activation",
                    isDeleted: false,
                },
                { $set: { accountStatus: "active" } },
                mongoSession
            );
            expect(restaurantRepo.makeOwnerRestaurantsPublic).toHaveBeenCalledWith(
                pendingAuth.userId,
                mongoSession
            );
            expect(authEmail.sendMail).not.toHaveBeenCalled();
        });

        it("should reject an expired or previously consumed activation token without updating the account", async () => {
            userAuthRepo.getUserAuthByActivationToken.mockResolvedValue(null);

            await expect(
                authService.activateOwnerAccount(
                    "expired-or-consumed-token",
                    "NewSecurePassword123"
                )
            ).rejects.toMatchObject({ status: 400 });

            expect(userAuthRepo.updateUserAuth).not.toHaveBeenCalled();
            expect(userRepo.updateUser).not.toHaveBeenCalled();
            expect(restaurantRepo.makeOwnerRestaurantsPublic).not.toHaveBeenCalled();
        });

        it("should send a new activation token only for pending owner accounts", async () => {
            const pendingOwner = {
                ...createdUser,
                role: "owner",
                accountStatus: "pending_activation",
            };
            userRepo.getUser.mockResolvedValue(pendingOwner);
            userAuthRepo.getUserAuthByEmail.mockResolvedValue(userAuthMock);
            userAuthRepo.updateUserAuth.mockResolvedValue(userAuthMock);

            await expect(
                authService.resendOwnerActivationToken(email)
            ).resolves.toMatchObject({
                message: expect.stringContaining("If an owner account is awaiting activation"),
            });

            const update = userAuthRepo.updateUserAuth.mock.calls[0][1];
            expect(update.$set.activationTokenHash).toMatch(/^[a-f0-9]{64}$/);
            expect(update.$set.activationTokenExpiresAt).toEqual(expect.any(Date));
            expect(JSON.stringify(update)).not.toContain("one-time");
            expect(authEmail.sendMail).toHaveBeenCalledWith(
                expect.objectContaining({
                    to: email,
                    subject: expect.stringContaining("Owner Account Activation"),
                })
            );
        });

        it("should return the generic message for owners who are no longer pending", async () => {
            userRepo.getUser.mockResolvedValue({
                ...createdUser,
                role: "owner",
                accountStatus: "active",
            });
            userAuthRepo.getUserAuthByEmail.mockResolvedValue(userAuthMock);

            await expect(
                authService.resendOwnerActivationToken(email)
            ).resolves.toMatchObject({
                message: "If an owner account is awaiting activation, an email has been sent.",
            });

            expect(userAuthRepo.updateUserAuth).not.toHaveBeenCalled();
            expect(authEmail.sendMail).not.toHaveBeenCalled();
        });

        it("should roll back a resend token when the activation email cannot be sent", async () => {
            userRepo.getUser.mockResolvedValue({
                ...createdUser,
                role: "owner",
                accountStatus: "pending_activation",
            });
            userAuthRepo.getUserAuthByEmail.mockResolvedValue(userAuthMock);
            userAuthRepo.updateUserAuth.mockResolvedValue(userAuthMock);
            authEmail.sendMail.mockRejectedValue(new Error("smtp unavailable"));

            await expect(authService.resendOwnerActivationToken(email))
                .rejects.toThrow("smtp unavailable");

            const [newHash] = [
                userAuthRepo.updateUserAuth.mock.calls[0][1].$set.activationTokenHash,
            ];
            expect(userAuthRepo.updateUserAuth).toHaveBeenLastCalledWith(
                { _id: userAuthMock._id, activationTokenHash: newHash },
                {
                    $unset: {
                        activationTokenHash: 1,
                        activationTokenExpiresAt: 1,
                    },
                }
            );
        });

        it("should reject activation requests without a token", async () => {
            await expect(
                authService.activateOwnerAccount("", "NewSecurePassword123")
            ).rejects.toMatchObject({ status: 400 });

            expect(userAuthRepo.getUserAuthByActivationToken).not.toHaveBeenCalled();
        });

        it("should reject activation when the password update loses its single-use race", async () => {
            const activationToken = "race-loser-token";
            userAuthRepo.getUserAuthByActivationToken.mockResolvedValue({
                ...userAuthMock,
                activationTokenHash: token.hashToken(activationToken),
                activationTokenExpiresAt: new Date(Date.now() + 60_000),
            });
            userAuthRepo.updateUserAuth.mockResolvedValue(null);

            await expect(
                authService.activateOwnerAccount(activationToken, "NewSecurePassword123")
            ).rejects.toMatchObject({ status: 400 });

            expect(userRepo.updateUser).not.toHaveBeenCalled();
            expect(restaurantRepo.makeOwnerRestaurantsPublic).not.toHaveBeenCalled();
        });

        it("should reject activation when the owner account update fails", async () => {
            const activationToken = "account-update-failure-token";
            userAuthRepo.getUserAuthByActivationToken.mockResolvedValue({
                ...userAuthMock,
                activationTokenHash: token.hashToken(activationToken),
                activationTokenExpiresAt: new Date(Date.now() + 60_000),
            });
            userAuthRepo.updateUserAuth.mockResolvedValue(userAuthMock);
            userRepo.updateUser.mockResolvedValue(null);

            await expect(
                authService.activateOwnerAccount(activationToken, "NewSecurePassword123")
            ).rejects.toMatchObject({ status: 400 });

            expect(restaurantRepo.makeOwnerRestaurantsPublic).not.toHaveBeenCalled();
        });

        it("should refuse to build activation links when the URL is not configured", async () => {
            const configuredUrl = process.env.OWNER_ACTIVATION_URL;
            delete process.env.OWNER_ACTIVATION_URL;

            await expect(
                authService.sendOwnerActivationEmail(email, "raw-activation-token")
            ).rejects.toThrow("OWNER_ACTIVATION_URL is not configured");

            expect(authEmail.sendMail).not.toHaveBeenCalled();
            process.env.OWNER_ACTIVATION_URL = configuredUrl;
        });
    });

    describe("provisionPendingOwner", () => {
        it("should provision a pending owner with a hashed single-use activation token", async () => {
            const result = await authService.provisionPendingOwner(
                {
                    firstName: "Mona",
                    lastName: "Hassan",
                    email: "MONA@example.test",
                },
                mongoSession
            );

            expect(userRepo.createUser).toHaveBeenCalledWith(
                {
                    firstName: "Mona",
                    lastName: "Hassan",
                    role: "owner",
                    accountStatus: "pending_activation",
                },
                mongoSession
            );

            const authData = userAuthRepo.createUserAuth.mock.calls[0][0];
            expect(authData).toMatchObject({
                userId: createdUser._id,
                email: "mona@example.test",
            });
            expect(authData.activationTokenHash).toMatch(/^[a-f0-9]{64}$/);
            expect(authData.activationTokenExpiresAt).toEqual(expect.any(Date));
            expect(JSON.stringify(authData)).not.toContain(result.activationToken);

            expect(result.user).toBe(createdUser);
            expect(result.activationToken).toMatch(/^[a-f0-9]{64}$/);
            expect(result.activationTokenHash).toBe(token.hashToken(result.activationToken));
        });
    });

    describe("forgotPassword", () => {
        it("should reject when the OTP hashing secret is not configured", async () => {
            userAuthRepo.getUserAuthByEmailForPasswordReset
                .mockResolvedValue(userAuthMock);
            delete process.env.RESET_OTP_SECRET;

            await expect(
                authService.forgotPassword(email)
            ).rejects.toThrow("RESET_OTP_SECRET is not configured");

            expect(userAuthRepo.updateUserAuth).not.toHaveBeenCalled();
            expect(authEmail.sendMail).not.toHaveBeenCalled();
        });

        it("should generate and send reset OTP", async () => {
            userAuthRepo.getUserAuthByEmailForPasswordReset
                .mockResolvedValue(userAuthMock);

            const result = await authService.forgotPassword(
                "MARWAN@example.com"
            );

            expect(userAuthRepo.getUserAuthByEmailForPasswordReset)
                .toHaveBeenCalledWith(email);

            expect(userAuthRepo.updateUserAuth).toHaveBeenCalledWith(
                { _id: userAuthMock._id },
                expect.objectContaining({
                    $set: expect.objectContaining({
                        resetOtpHash: expect.any(String),
                        resetOtpExpiresAt: expect.any(Date),
                        resetOtpAttempts: 0,
                    }),
                    $unset: expect.objectContaining({
                        resetOtpVerifiedAt: 1,
                    }),
                })
            );

            expect(authEmail.sendMail).toHaveBeenCalledWith(
                expect.objectContaining({
                    to: email,
                    subject: "Bite UP - Password Reset",
                    html: expect.stringMatching(/[A-Z0-9]{6}/),
                })
            );

            expect(result).toEqual({
                message: "If an account exists with this email, a reset code has been sent.",
            });
        });

        it("should return generic response if account does not exist", async () => {
            userAuthRepo.getUserAuthByEmailForPasswordReset
                .mockResolvedValue(null);

            const result = await authService.forgotPassword(email);

            expect(authEmail.sendMail).not.toHaveBeenCalled();

            expect(result.message).toBe(
                "If an account exists with this email, a reset code has been sent."
            );
        });

        it("should not send reset OTP for Google-only account", async () => {
            userAuthRepo.getUserAuthByEmailForPasswordReset
                .mockResolvedValue({
                    ...userAuthMock,
                    passwordHash: null,
                });

            await authService.forgotPassword(email);

            expect(authEmail.sendMail).not.toHaveBeenCalled();
        });

        it("should clear OTP and return generic response when email sending fails", async () => {
            userAuthRepo.getUserAuthByEmailForPasswordReset
                .mockResolvedValue(userAuthMock);
            const consoleErrorSpy = jest
                .spyOn(console, "error")
                .mockImplementation(() => {});

            authEmail.sendMail.mockRejectedValue(
                new Error("Email sending failed")
            );

            const result = await authService.forgotPassword(email);

            expect(result).toEqual({
                message: "If an account exists with this email, a reset code has been sent.",
            });
            expect(userAuthRepo.updateUserAuth).toHaveBeenCalledTimes(2);
            expect(userAuthRepo.updateUserAuth).toHaveBeenLastCalledWith(
                {
                    _id: userAuthMock._id,
                    resetOtpHash: expect.any(String),
                },
                {
                    $unset: {
                        resetOtpHash: 1,
                        resetOtpExpiresAt: 1,
                        resetOtpVerifiedAt: 1,
                    },
                    $set: {
                        resetOtpAttempts: 0,
                    },
                }
            );
            expect(consoleErrorSpy).toHaveBeenCalledTimes(1);
            const logEntry = JSON.parse(consoleErrorSpy.mock.calls[0][0]);
            expect(logEntry).toMatchObject({
                level: "error",
                event: "password_reset_email_failed",
                errorName: "Error",
                message: "Email sending failed",
            });
            expect(logEntry).not.toHaveProperty("otp");
            consoleErrorSpy.mockRestore();
        });

        it("should not fail when mailer rejects with ETIMEDOUT", async () => {
            userAuthRepo.getUserAuthByEmailForPasswordReset
                .mockResolvedValue(userAuthMock);
            const consoleErrorSpy = jest
                .spyOn(console, "error")
                .mockImplementation(() => {});
            const timeoutError = Object.assign(
                new Error("Connection timeout"),
                { code: "ETIMEDOUT" }
            );

            authEmail.sendMail.mockRejectedValue(timeoutError);

            const result = await authService.forgotPassword(email);

            expect(result).toEqual({
                message: "If an account exists with this email, a reset code has been sent.",
            });
            expect(userAuthRepo.updateUserAuth).toHaveBeenCalledTimes(2);
            const logEntry = JSON.parse(consoleErrorSpy.mock.calls[0][0]);
            expect(logEntry).toMatchObject({
                level: "error",
                event: "password_reset_email_failed",
                errorCode: "ETIMEDOUT",
                message: "Connection timeout",
            });
            consoleErrorSpy.mockRestore();
        });

        it("should not fail when mailer rejects with CONNECT_TIMEOUT", async () => {
            userAuthRepo.getUserAuthByEmailForPasswordReset
                .mockResolvedValue(userAuthMock);
            const consoleErrorSpy = jest
                .spyOn(console, "error")
                .mockImplementation(() => {});
            const timeoutError = Object.assign(
                new Error("Connection timeout"),
                { code: "CONNECT_TIMEOUT" }
            );

            authEmail.sendMail.mockRejectedValue(timeoutError);

            const result = await authService.forgotPassword(email);

            expect(result).toEqual({
                message: "If an account exists with this email, a reset code has been sent.",
            });
            const logEntry = JSON.parse(consoleErrorSpy.mock.calls[0][0]);
            expect(logEntry).toMatchObject({
                level: "error",
                event: "password_reset_email_failed",
                errorCode: "CONNECT_TIMEOUT",
            });
            consoleErrorSpy.mockRestore();
        });

        it("should still return generic response when OTP cleanup fails after mailer error", async () => {
            userAuthRepo.getUserAuthByEmailForPasswordReset
                .mockResolvedValue(userAuthMock);
            const consoleErrorSpy = jest
                .spyOn(console, "error")
                .mockImplementation(() => {});
            userAuthRepo.updateUserAuth
                .mockResolvedValueOnce(resetUserAuth())
                .mockRejectedValueOnce(new Error("cleanup failed"));
            authEmail.sendMail.mockRejectedValue(
                Object.assign(new Error("Connection timeout"), {
                    code: "ETIMEDOUT",
                })
            );

            const result = await authService.forgotPassword(email);

            expect(result).toEqual({
                message: "If an account exists with this email, a reset code has been sent.",
            });
            expect(consoleErrorSpy).toHaveBeenCalledTimes(2);
            consoleErrorSpy.mockRestore();
        });
    });

    describe("verifyResetOtp", () => {
        it("should verify valid OTP", async () => {
            userAuthRepo.getUserAuthByEmailForPasswordReset
                .mockResolvedValue(resetUserAuth());

            const result = await authService.verifyResetOtp(email, otp);

            expect(userAuthRepo.updateUserAuth).toHaveBeenCalledWith(
                expect.objectContaining({
                    _id: "auth123",
                    resetOtpHash: hashOtp(otp),
                    resetOtpExpiresAt: {
                        $gt: expect.any(Date),
                    },
                    resetOtpAttempts: {
                        $lt: 5,
                    },
                }),
                {
                    $set: {
                        resetOtpVerifiedAt: expect.any(Date),
                    },
                }
            );

            expect(result).toEqual({
                message: "Reset code verified successfully",
            });
        });

        it("should accept lowercase OTP", async () => {
            userAuthRepo.getUserAuthByEmailForPasswordReset
                .mockResolvedValue(resetUserAuth());

            await expect(
                authService.verifyResetOtp(email, otp.toLowerCase())
            ).resolves.toEqual({
                message: "Reset code verified successfully",
            });
        });

        it("should reject invalid OTP", async () => {
            userAuthRepo.getUserAuthByEmailForPasswordReset
                .mockResolvedValue(resetUserAuth());

            await expect(
                authService.verifyResetOtp(email, "XXXXXX")
            ).rejects.toMatchObject({ status: 400 });

            expect(userAuthRepo.updateUserAuth).toHaveBeenCalledWith(
                expect.objectContaining({
                    resetOtpAttempts: { $lt: 5 },
                }),
                {
                    $inc: { resetOtpAttempts: 1 },
                }
            );
        });

        it("should reject when recording an invalid OTP attempt fails", async () => {
            userAuthRepo.getUserAuthByEmailForPasswordReset
                .mockResolvedValue(resetUserAuth());
            userAuthRepo.updateUserAuth.mockResolvedValue(null);

            await expect(
                authService.verifyResetOtp(email, "XXXXXX")
            ).rejects.toMatchObject({ status: 400 });

            expect(userAuthRepo.updateUserAuth).toHaveBeenCalledWith(
                expect.objectContaining({
                    resetOtpAttempts: { $lt: 5 },
                }),
                {
                    $inc: { resetOtpAttempts: 1 },
                }
            );
        });

        it("should reject malformed OTP", async () => {
            await expect(
                authService.verifyResetOtp(email, "123")
            ).rejects.toMatchObject({ status: 400 });

            expect(userAuthRepo.updateUserAuth).toHaveBeenCalledWith(
                expect.objectContaining({
                    resetOtpAttempts: { $lt: 5 },
                }),
                {
                    $inc: { resetOtpAttempts: 1 },
                }
            );
        });

        it("should reject expired OTP", async () => {
            userAuthRepo.getUserAuthByEmailForPasswordReset
                .mockResolvedValue(resetUserAuth({
                    resetOtpExpiresAt: new Date(Date.now() - 1000),
                }));

            await expect(
                authService.verifyResetOtp(email, otp)
            ).rejects.toMatchObject({ status: 400 });
        });

        it("should reject after maximum attempts", async () => {
            userAuthRepo.getUserAuthByEmailForPasswordReset
                .mockResolvedValue(resetUserAuth({
                    resetOtpAttempts: 5,
                }));

            await expect(
                authService.verifyResetOtp(email, otp)
            ).rejects.toMatchObject({ status: 400 });
        });

        it("should reject if OTP does not exist", async () => {
            userAuthRepo.getUserAuthByEmailForPasswordReset
                .mockResolvedValue(null);

            await expect(
                authService.verifyResetOtp(email, otp)
            ).rejects.toMatchObject({ status: 400 });
        });

        it("should reject if atomic verification update fails", async () => {
            userAuthRepo.getUserAuthByEmailForPasswordReset
                .mockResolvedValue(resetUserAuth());

            userAuthRepo.updateUserAuth.mockResolvedValue(null);

            await expect(
                authService.verifyResetOtp(email, otp)
            ).rejects.toMatchObject({ status: 400 });
        });
    });

    describe("resetPassword", () => {
        it("should reset password and revoke all sessions", async () => {
            userAuthRepo.getUserAuthByEmailForPasswordReset
                .mockResolvedValue(resetUserAuth());

            const result = await authService.resetPassword(
                email,
                otp,
                "NewPassword123"
            );

            expect(bcrypt.genSalt).toHaveBeenCalledWith(10);
            expect(bcrypt.hash).toHaveBeenCalledWith(
                "NewPassword123",
                "generatedSalt"
            );

            expect(userAuthRepo.updateUserAuth).toHaveBeenCalledWith(
                expect.objectContaining({
                    _id: "auth123",
                    resetOtpHash: hashOtp(otp),
                    resetOtpVerifiedAt: expect.any(Date),
                    resetOtpExpiresAt: {
                        $gt: expect.any(Date),
                    },
                    resetOtpAttempts: {
                        $lt: 5,
                    },
                }),
                expect.objectContaining({
                    $set: expect.objectContaining({
                        passwordHash: "hashedPassword123",
                        resetOtpAttempts: 0,
                    }),
                    $unset: expect.objectContaining({
                        resetOtpHash: 1,
                        resetOtpExpiresAt: 1,
                        resetOtpVerifiedAt: 1,
                    }),
                }),
                mongoSession
            );

            expect(sessionService.revokeAllSessions)
                .toHaveBeenCalledWith("user123", mongoSession);

            expect(mongoSession.endSession).toHaveBeenCalledTimes(1);

            expect(result).toEqual({
                message: "Password reset successfully. Please login again.",
            });
        });

        it("should accept lowercase OTP", async () => {
            userAuthRepo.getUserAuthByEmailForPasswordReset
                .mockResolvedValue(resetUserAuth());

            await expect(
                authService.resetPassword(
                    email,
                    otp.toLowerCase(),
                    "NewPassword123"
                )
            ).resolves.toMatchObject({
                message: "Password reset successfully. Please login again.",
            });
        });

        it("should reject invalid OTP", async () => {
            userAuthRepo.getUserAuthByEmailForPasswordReset
                .mockResolvedValue(resetUserAuth());

            await expect(
                authService.resetPassword(email, "XXXXXX", "NewPassword123")
            ).rejects.toMatchObject({ status: 400 });

            expect(mongoose.startSession).not.toHaveBeenCalled();
        });

        it("should reject unverified OTP", async () => {
            userAuthRepo.getUserAuthByEmailForPasswordReset
                .mockResolvedValue(resetUserAuth({
                    resetOtpVerifiedAt: null,
                }));

            await expect(
                authService.resetPassword(email, otp, "NewPassword123")
            ).rejects.toMatchObject({ status: 400 });
        });

        it("should reject expired OTP", async () => {
            userAuthRepo.getUserAuthByEmailForPasswordReset
                .mockResolvedValue(resetUserAuth({
                    resetOtpExpiresAt: new Date(Date.now() - 1000),
                }));

            await expect(
                authService.resetPassword(email, otp, "NewPassword123")
            ).rejects.toMatchObject({ status: 400 });
        });

        it("should reject after maximum attempts", async () => {
            userAuthRepo.getUserAuthByEmailForPasswordReset
                .mockResolvedValue(resetUserAuth({
                    resetOtpAttempts: 5,
                }));

            await expect(
                authService.resetPassword(email, otp, "NewPassword123")
            ).rejects.toMatchObject({ status: 400 });
        });

        it("should reject if atomic password update fails", async () => {
            userAuthRepo.getUserAuthByEmailForPasswordReset
                .mockResolvedValue(resetUserAuth());

            userAuthRepo.updateUserAuth.mockResolvedValue(null);

            await expect(
                authService.resetPassword(email, otp, "NewPassword123")
            ).rejects.toMatchObject({ status: 400 });

            expect(sessionService.revokeAllSessions).not.toHaveBeenCalled();
            expect(mongoSession.endSession).toHaveBeenCalledTimes(1);
        });

        it("should rollback transaction if session revocation fails", async () => {
            userAuthRepo.getUserAuthByEmailForPasswordReset
                .mockResolvedValue(resetUserAuth());

            sessionService.revokeAllSessions.mockRejectedValue(
                new Error("Session revocation failed")
            );

            await expect(
                authService.resetPassword(email, otp, "NewPassword123")
            ).rejects.toThrow("Session revocation failed");

            expect(mongoSession.endSession).toHaveBeenCalledTimes(1);
        });

        it("should end MongoDB session if transaction fails", async () => {
            userAuthRepo.getUserAuthByEmailForPasswordReset
                .mockResolvedValue(resetUserAuth());

            mongoSession.withTransaction.mockRejectedValue(
                new Error("Transaction failed")
            );

            await expect(
                authService.resetPassword(email, otp, "NewPassword123")
            ).rejects.toThrow("Transaction failed");

            expect(mongoSession.endSession).toHaveBeenCalledTimes(1);
        });
    });
});
