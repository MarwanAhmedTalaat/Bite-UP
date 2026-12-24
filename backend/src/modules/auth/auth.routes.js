const express = require("express");
const authController = require("./auth.controller");
const validate = require("../../core/middleware/Validation");
const authValidation = require("./auth.validation");
const csrfProtection = require("../../core/middleware/csrfProtection");
const {
    authLimiter,
    passwordResetLimiter,
    ownerActivationLimiter,
} = require("../../core/middleware/rateLimit");

const router = express.Router();

router
    .route("/register")
    .post(authLimiter, validate(authValidation.registerSchema), authController.register);

router
    .route("/login")
    .post(authLimiter, validate(authValidation.loginSchema), authController.login);

router
    .route("/google")
    .post(authLimiter, validate(authValidation.googleAuthSchema), authController.googleLogin);

router
    .route("/refresh")
    .post(csrfProtection, authController.refresh);

router
    .route("/logout")
    .post(csrfProtection, authController.logout);

router
    .route("/forgot-password")
    .post(passwordResetLimiter, validate(authValidation.forgotPasswordSchema), authController.forgotPassword);

router
    .route("/verify-reset-otp")
    .post(passwordResetLimiter, validate(authValidation.verifyResetOtpSchema), authController.verifyResetOtp);

router
    .route("/reset-password")
    .post(passwordResetLimiter, validate(authValidation.resetPasswordSchema), authController.resetPassword);

router
    .route("/owner-activation/activate")
    .post(
        ownerActivationLimiter,
        validate(authValidation.ownerActivationSchema),
        authController.activateOwnerAccount
    );

router
    .route("/owner-activation/resend")
    .post(
        ownerActivationLimiter,
        validate(authValidation.resendOwnerActivationSchema),
        authController.resendOwnerActivationToken
    );

module.exports = router;
