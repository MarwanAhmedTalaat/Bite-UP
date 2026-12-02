const express = require("express");
const authController = require("./auth.controller");
const validate = require("../../core/middleware/Validation");
const authValidation = require("./auth.validation");
const csrfProtection = require("../../core/middleware/csrfProtection");

const router = express.Router();

router
    .route("/register")
    .post(validate(authValidation.registerSchema), authController.register);

router
    .route("/login")
    .post(validate(authValidation.loginSchema), authController.login);

router
    .route("/google")
    .post(validate(authValidation.googleAuthSchema), authController.googleLogin);

router
    .route("/refresh")
    .post(csrfProtection, authController.refresh);

router
    .route("/forgot-password")
    .post(validate(authValidation.forgotPasswordSchema),authController.forgotPassword);

router
    .route("/verify-reset-otp")
    .post(validate(authValidation.verifyResetOtpSchema),authController.verifyResetOtp);

router
    .route("/reset-password")
    .post(validate(authValidation.resetPasswordSchema),authController.resetPassword);

module.exports = router;
