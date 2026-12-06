const { z } = require("zod");

const registerSchema = z.object({
    firstName: z.string().trim().min(2).max(50),
    lastName: z.string().trim().min(2).max(50),
    email: z.string().trim().email().toLowerCase(),
    phone: z.string().trim().regex(
        /^(?:01[0125][0-9]{8}|\+201[0125][0-9]{8})$/,
        "Please enter a valid Egyptian phone number"
    ),
    password: z.string().min(8),
}).strict();

const loginSchema = z.object({
    identifier: z.string().trim().min(1),
    password: z.string().min(1),
}).strict();

const googleAuthSchema = z.object({
    idToken: z.string().min(1),
}).strict();

const forgotPasswordSchema = z.object({
    email: z.string().trim().email().toLowerCase(),
}).strict();

const verifyResetOtpSchema = z.object({
    email: z.string().trim().email().toLowerCase(),
    otp: z.string().regex(
        /^[A-Z0-9]{6}$/i,
        "OTP must contain exactly 6 letters or numbers"
    ),
}).strict();

const resetPasswordSchema = z.object({
    email: z.string().trim().email().toLowerCase(),
    otp: z.string().regex(
        /^[A-Z0-9]{6}$/i,
        "OTP must contain exactly 6 letters or numbers"
    ),
    newPassword: z.string().min(8),
}).strict();

const ownerActivationSchema = z.object({
    token: z.string().min(1).max(256),
    newPassword: z.string().min(8).max(128),
}).strict();

const resendOwnerActivationSchema = z.object({
    email: z.string().trim().email().toLowerCase(),
}).strict();

module.exports = {
    registerSchema,
    loginSchema,
    googleAuthSchema,
    forgotPasswordSchema,
    verifyResetOtpSchema,
    resetPasswordSchema,
    ownerActivationSchema,
    resendOwnerActivationSchema,
};
