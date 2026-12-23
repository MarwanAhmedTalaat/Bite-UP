
const mongoose = require("mongoose");
const bcrypt = require("bcrypt");
const crypto = require("crypto");

const userRepo = require("../user/user.repository");
const userAuthRepo = require("./userAuth.repository");
const restaurantRepo = require("../restaurant/restaurant.repository");
const AppError = require("../../core/utils/AppError");
const sessionService = require("../session/session.service");
const token = require("../../core/utils/token");
const googleAuth = require("../../core/utils/googleAuth");
const authEmail = require("../../core/services/mail.Templete");

const OTP_EXPIRY_MINUTES = 10;
const MAX_OTP_ATTEMPTS = 5;
const OWNER_ACTIVATION_EXPIRY_HOURS = 24;
const OWNER_ACTIVATION_GENERIC_MESSAGE =
    "If an owner account is awaiting activation, an email has been sent.";

const normalizeEgyptianPhone = (phone) => {
    return phone.startsWith("+20") ? phone : `+20${phone.slice(1)}`;
};

const normalizeEmail = (email) => email.trim().toLowerCase();

const generateResetOtp = () => {
    const characters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";

    return Array.from({ length: 6 },() => characters[crypto.randomInt(characters.length)]).join("");
};

const hashResetOtp = (otp) => {
    if (!process.env.RESET_OTP_SECRET) throw new Error("RESET_OTP_SECRET is not configured");
    
    return crypto
        .createHmac("sha256", process.env.RESET_OTP_SECRET)
        .update(otp.toUpperCase())
        .digest("hex");
};

const isOtpMatch = (providedOtp, storedHash) => {
    const providedHash = Buffer.from(hashResetOtp(providedOtp), "hex");
    const savedHash = Buffer.from(storedHash, "hex");

    return (
        providedHash.length === savedHash.length && crypto.timingSafeEqual(providedHash, savedHash)
    )
};

const clearResetOtp = {
    $unset: {
        resetOtpHash: 1,
        resetOtpExpiresAt: 1,
        resetOtpVerifiedAt: 1,
    },
    $set: {
        resetOtpAttempts: 0,
    },
};

const createOwnerActivationToken = () => crypto.randomBytes(32).toString("hex");

const getOwnerActivationUrl = (activationToken) => {
    if (!process.env.OWNER_ACTIVATION_URL) {
        throw new Error("OWNER_ACTIVATION_URL is not configured");
    }

    const activationUrl = new URL(process.env.OWNER_ACTIVATION_URL);
    activationUrl.hash = new URLSearchParams({ token: activationToken }).toString();
    return activationUrl.toString();
};

const sendOwnerActivationEmail = async (email, activationToken) => {
    return authEmail.sendOwnerActivationEmail(
        email,
        getOwnerActivationUrl(activationToken),
        OWNER_ACTIVATION_EXPIRY_HOURS
    );
};

const createAuthResponse = async (user, deviceInfo, ipAddress) => {
    const { session, refreshToken } = await sessionService.createSession(
        user._id,
        deviceInfo,
        ipAddress
    );

    const accessToken = token.generateAccessToken(
        user._id,
        user.role,
        session._id
    );

    return {
        accessToken,
        refreshToken,
    };
};

exports.register = async (data) => {
    const { firstName, lastName, email, phone, password } = data;

    const normalizedEmail = normalizeEmail(email);
    const normalizedPhone = normalizeEgyptianPhone(phone.trim());

    const existEmail = await userAuthRepo.getUserAuthByEmail(normalizedEmail);
    if (existEmail) throw new AppError(400, "Account already exists");

    const existPhone = await userAuthRepo.getUserAuthByPhone(normalizedPhone);
    if (existPhone) throw new AppError(400, "Account already exists");

    const salt = await bcrypt.genSalt(+process.env.SALT);
    const passwordHash = await bcrypt.hash(password, salt);

    const session = await mongoose.startSession();

    try {
        await session.withTransaction(async () => {
            const userData = {
                firstName,
                lastName,
                role: "customer",
                accountStatus: "active",
            };

            const createdUser = await userRepo.createUser(userData, session);

            const authData = {
                userId: createdUser._id,
                email: normalizedEmail,
                phone: normalizedPhone,
                passwordHash,
            };

            await userAuthRepo.createUserAuth(authData, session);
        });
    } catch (error) {
        if (error.code === 11000) {
            throw new AppError(400, "Account already exists");
        }

        throw error;
    } finally {
        await session.endSession();
    }

    return {
        message: "Account created successfully",
    };
};

exports.provisionPendingOwner = async (data, mongoSession) => {
    const activationToken = createOwnerActivationToken();
    const activationTokenHash = token.hashToken(activationToken);
    const activationTokenExpiresAt = new Date(
        Date.now() + OWNER_ACTIVATION_EXPIRY_HOURS * 60 * 60 * 1000
    );

    const user = await userRepo.createUser(
        {
            firstName: data.firstName,
            lastName: data.lastName,
            role: "owner",
            accountStatus: "pending_activation",
        },
        mongoSession
    );

    await userAuthRepo.createUserAuth(
        {
            userId: user._id,
            email: data.email.trim().toLowerCase(),
            activationTokenHash,
            activationTokenExpiresAt,
        },
        mongoSession
    );

    return { user, activationToken, activationTokenHash };
};

exports.sendOwnerActivationEmail = sendOwnerActivationEmail;

exports.activateOwnerAccount = async (activationToken, newPassword) => {
    if (!activationToken) {
        throw new AppError(400, "Invalid or expired activation token");
    }

    const activationTokenHash = token.hashToken(activationToken);
    const salt = await bcrypt.genSalt(+process.env.SALT);
    const passwordHash = await bcrypt.hash(newPassword, salt);
    const mongoSession = await mongoose.startSession();

    try {
        await mongoSession.withTransaction(async () => {
            const userAuth = await userAuthRepo.getUserAuthByActivationToken(
                activationTokenHash,
                mongoSession
            );

            if (!userAuth) {
                throw new AppError(400, "Invalid or expired activation token");
            }

            const updatedUserAuth = await userAuthRepo.updateUserAuth(
                {
                    _id: userAuth._id,
                    activationTokenHash,
                    activationTokenExpiresAt: { $gt: new Date() },
                },
                {
                    $set: { passwordHash },
                    $unset: {
                        activationTokenHash: 1,
                        activationTokenExpiresAt: 1,
                    },
                },
                mongoSession
            );

            if (!updatedUserAuth) {
                throw new AppError(400, "Invalid or expired activation token");
            }

            const activatedUser = await userRepo.updateUser(
                {
                    _id: userAuth.userId,
                    role: "owner",
                    accountStatus: "pending_activation",
                    isDeleted: false,
                },
                { $set: { accountStatus: "active" } },
                mongoSession
            );

            if (!activatedUser) {
                throw new AppError(400, "Invalid or expired activation token");
            }

            await restaurantRepo.makeOwnerRestaurantsPublic(
                userAuth.userId,
                mongoSession
            );
        });
    } finally {
        await mongoSession.endSession();
    }

    return { message: "Owner account activated successfully" };
};

exports.resendOwnerActivationToken = async (email) => {
    const normalizedEmail = normalizeEmail(email);
    const userAuth = await userAuthRepo.getUserAuthByEmail(normalizedEmail);

    if (!userAuth) return { message: OWNER_ACTIVATION_GENERIC_MESSAGE };

    const user = await userRepo.getUser(userAuth.userId);

    if (
        !user ||
        user.role !== "owner" ||
        user.accountStatus !== "pending_activation" ||
        user.isDeleted
    ) {
        return { message: OWNER_ACTIVATION_GENERIC_MESSAGE };
    }

    const activationToken = createOwnerActivationToken();
    const activationTokenHash = token.hashToken(activationToken);
    const activationTokenExpiresAt = new Date(
        Date.now() + OWNER_ACTIVATION_EXPIRY_HOURS * 60 * 60 * 1000
    );

    const updatedUserAuth = await userAuthRepo.updateUserAuth(
        { _id: userAuth._id, userId: user._id },
        {
            $set: {
                activationTokenHash,
                activationTokenExpiresAt,
            },
        }
    );

    if (!updatedUserAuth) return { message: OWNER_ACTIVATION_GENERIC_MESSAGE };

    try {
        await sendOwnerActivationEmail(normalizedEmail, activationToken);
    } catch (error) {
        await userAuthRepo.updateUserAuth(
            { _id: userAuth._id, activationTokenHash },
            {
                $unset: {
                    activationTokenHash: 1,
                    activationTokenExpiresAt: 1,
                },
            }
        );
        throw error;
    }

    return { message: OWNER_ACTIVATION_GENERIC_MESSAGE };
};

exports.login = async (data, deviceInfo, ipAddress) => {
    const { identifier, password } = data;

    const normalizedIdentifier = identifier.includes("@")
        ? normalizeEmail(identifier)
        : normalizeEgyptianPhone(identifier.trim());

    const userAuth = await userAuthRepo.getUserAuthByIdentifier(
        normalizedIdentifier
    );

    if (!userAuth) throw new AppError(401, "Invalid credentials");

    const isPasswordValid = await bcrypt.compare(
        password,
        userAuth.passwordHash
    );

    if (!isPasswordValid) throw new AppError(401, "Invalid credentials");

    const user = await userRepo.getUser(userAuth.userId);

    if (
        !user ||
        user.isDeleted ||
        user.accountStatus !== "active"
    ) {
        throw new AppError(403, "Account is not available");
    }

    return createAuthResponse(user, deviceInfo, ipAddress);
};

exports.googleLogin = async (idToken, deviceInfo, ipAddress) => {
    const googleUser = await googleAuth.verifyGoogleIdToken(idToken);

    let userAuth = await userAuthRepo.getUserAuthByGoogleId(
        googleUser.googleId
    );

    let user;

    if (userAuth) {
        user = await userRepo.getUser(userAuth.userId);
    } else {
        const existingEmail = await userAuthRepo.getUserAuthByEmail(
            googleUser.email
        );

        if (existingEmail) {
            throw new AppError(
                409,
                "An account with this email already exists. Please login using your existing account."
            );
        }

        const mongoSession = await mongoose.startSession();

        try {
            await mongoSession.withTransaction(async () => {
                const userData = {
                    firstName: googleUser.firstName,
                    lastName: googleUser.lastName,
                    avatar: googleUser.avatar,
                    role: "customer",
                    accountStatus: "active",
                };

                user = await userRepo.createUser(userData, mongoSession);

                const authData = {
                    userId: user._id,
                    email: googleUser.email,
                    googleId: googleUser.googleId,
                };

                userAuth = await userAuthRepo.createUserAuth(
                    authData,
                    mongoSession
                );
            });
        } catch (error) {
            if (error.code === 11000) {
                throw new AppError(409, "Account already exists");
            }

            throw error;
        } finally {
            await mongoSession.endSession();
        }
    }

    if (
        !user ||
        user.isDeleted ||
        user.accountStatus !== "active"
    ) {
        throw new AppError(403, "Account is not available");
    }

    return createAuthResponse(user, deviceInfo, ipAddress);
};

exports.refresh = async (refreshToken) => {
    if (!refreshToken) throw new AppError(401, "Refresh token is required");

    const { session, refreshToken: newRefreshToken } = await sessionService.rotateRefreshToken(refreshToken);
    const user = await userRepo.getUser(session.userId);

    if (!user || user.isDeleted || user.accountStatus !== "active") {
        await sessionService.revokeSession(session._id, session.userId);
        throw new AppError(403, "Account is not available");
    }

    const accessToken = token.generateAccessToken(user._id,user.role,session._id);

    return {
        accessToken,
        refreshToken: newRefreshToken,
    };
};

exports.logout = async (refreshToken) => {
    if (!refreshToken) return { message: "Logged out successfully" };

    try {
        const decoded = token.verifyRefreshToken(refreshToken);
        await sessionService.revokeSession(decoded.sid, decoded.sub);
    } catch {
        return { message: "Logged out successfully" };
    }

    return { message: "Logged out successfully" };
};

exports.forgotPassword = async (email) => {
    const normalizedEmail = normalizeEmail(email);

    const userAuth = await userAuthRepo.getUserAuthByEmailForPasswordReset(normalizedEmail);

    if (!userAuth || !userAuth.passwordHash) {
        return {
            message: "If an account exists with this email, a reset code has been sent.",
        };
    }

    const otp = generateResetOtp();
    const otpHash = hashResetOtp(otp);
    const expiresAt = new Date(
        Date.now() + OTP_EXPIRY_MINUTES * 60 * 1000
    );

    await userAuthRepo.updateUserAuth(
        { _id: userAuth._id },
        {
            $set: {
                resetOtpHash: otpHash,
                resetOtpExpiresAt: expiresAt,
                resetOtpAttempts: 0,
            },
            $unset: {
                resetOtpVerifiedAt: 1,
            },
        }
    );

    try {
        await authEmail.sendPasswordResetOtp(normalizedEmail, otp);
    } catch (error) {
        console.error(
            JSON.stringify({
                level: "error",
                event: "password_reset_email_failed",
                errorName: error?.name || "Error",
                errorCode: error?.code || "UNKNOWN",
                message: error?.message || "Unknown error",
            })
        );

        try {
            await userAuthRepo.updateUserAuth(
                { _id: userAuth._id, resetOtpHash: otpHash },
                clearResetOtp
            );
        } catch (cleanupError) {
            console.error(
                JSON.stringify({
                    level: "error",
                    event: "password_reset_otp_cleanup_failed",
                    errorName: cleanupError?.name || "Error",
                    errorCode: cleanupError?.code || "UNKNOWN",
                    message: cleanupError?.message || "Unknown error",
                })
            );
        }
    }

    return {
        message: "If an account exists with this email, a reset code has been sent.",
    };
};

exports.verifyResetOtp = async (email, otp) => {
    const normalizedEmail = normalizeEmail(email);
    const userAuth =
        await userAuthRepo.getUserAuthByEmailForPasswordReset(normalizedEmail);

    if (
        !userAuth ||
        !userAuth.resetOtpHash ||
        !userAuth.resetOtpExpiresAt ||
        userAuth.resetOtpExpiresAt <= new Date() ||
        userAuth.resetOtpAttempts >= MAX_OTP_ATTEMPTS
    ) {
        throw new AppError(400, "Invalid or expired reset code");
    }

    const isValid = isOtpMatch(otp, userAuth.resetOtpHash);

    if (!isValid) {
        const updatedUserAuth = await userAuthRepo.updateUserAuth(
            {
                _id: userAuth._id,
                resetOtpHash: userAuth.resetOtpHash,
                resetOtpExpiresAt: { $gt: new Date() },
                resetOtpAttempts: { $lt: MAX_OTP_ATTEMPTS },
            },
            {
                $inc: { resetOtpAttempts: 1 },
            }
        );

        if (!updatedUserAuth) {
            throw new AppError(400, "Invalid or expired reset code");
        }

        throw new AppError(400, "Invalid or expired reset code");
    }

    const verifiedUserAuth = await userAuthRepo.updateUserAuth(
        {
            _id: userAuth._id,
            resetOtpHash: userAuth.resetOtpHash,
            resetOtpExpiresAt: { $gt: new Date() },
            resetOtpAttempts: { $lt: MAX_OTP_ATTEMPTS },
        },
        {
            $set: {
                resetOtpVerifiedAt: new Date(),
            },
        }
    );

    if (!verifiedUserAuth) {
        throw new AppError(400, "Invalid or expired reset code");
    }

    return {
        message: "Reset code verified successfully",
    };
};


exports.resetPassword = async (email, otp, newPassword) => {
    const normalizedEmail = normalizeEmail(email);

    const userAuth =
        await userAuthRepo.getUserAuthByEmailForPasswordReset(normalizedEmail);

    if (
        !userAuth ||
        !userAuth.passwordHash ||
        !userAuth.resetOtpHash ||
        !userAuth.resetOtpVerifiedAt ||
        !userAuth.resetOtpExpiresAt ||
        userAuth.resetOtpExpiresAt <= new Date() ||
        userAuth.resetOtpAttempts >= MAX_OTP_ATTEMPTS
    ) {
        throw new AppError(400, "Invalid or expired reset code");
    }

    if (!isOtpMatch(otp, userAuth.resetOtpHash)) {
        throw new AppError(400, "Invalid or expired reset code");
    }

    const salt = await bcrypt.genSalt(+process.env.SALT);
    const passwordHash = await bcrypt.hash(newPassword, salt);

    const mongoSession = await mongoose.startSession();

    try {
        await mongoSession.withTransaction(async () => {
            const updatedUserAuth = await userAuthRepo.updateUserAuth(
                {
                    _id: userAuth._id,
                    resetOtpHash: userAuth.resetOtpHash,
                    resetOtpVerifiedAt: userAuth.resetOtpVerifiedAt,
                    resetOtpExpiresAt: { $gt: new Date() },
                    resetOtpAttempts: { $lt: MAX_OTP_ATTEMPTS },
                },
                {
                    $set: {
                        passwordHash,
                        resetOtpAttempts: 0,
                    },
                    $unset: {
                        resetOtpHash: 1,
                        resetOtpExpiresAt: 1,
                        resetOtpVerifiedAt: 1,
                    },
                },
                mongoSession
            );

            if (!updatedUserAuth) throw new AppError(400, "Invalid or expired reset code");
            
            await sessionService.revokeAllSessions(
                userAuth.userId,
                mongoSession
            );
        });
    } finally {
        await mongoSession.endSession();
    }

    return {
        message: "Password reset successfully. Please login again.",
    };
};

