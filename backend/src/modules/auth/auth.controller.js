const catchAsync = require("../../core/utils/catchAsync");
const authService = require("./auth.service");
const csrf = require("../../core/utils/csrf");

const setRefreshTokenCookie = (res, refreshToken) => {
    res.cookie("refreshToken", refreshToken, {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: process.env.COOKIE_SAME_SITE || "lax",
        path: "/api/auth",
        maxAge: 30 * 24 * 60 * 60 * 1000,
    });
};

const setCsrfCookie = (res, csrfToken) => {
    res.cookie("csrfToken", csrfToken, {
        httpOnly: false,
        secure: process.env.NODE_ENV === "production",
        sameSite: process.env.COOKIE_SAME_SITE || "lax",
        path: "/api/auth",
        maxAge: 30 * 24 * 60 * 60 * 1000,
    });
};

const clearAuthCookies = res => {
    const options = {
        secure: process.env.NODE_ENV === "production",
        sameSite: process.env.COOKIE_SAME_SITE || "lax",
        path: "/api/auth",
    };

    res.clearCookie("refreshToken", { ...options, httpOnly: true });
    res.clearCookie("csrfToken", { ...options, httpOnly: false });
};

const sendAuthResponse = (res, result, clientType, statusCode = 200) => {
    const responseData = {
        accessToken: result.accessToken,
    };

    if (clientType === "web") {
        const csrfToken = csrf.generateCsrfToken(result.refreshToken);

        setRefreshTokenCookie(res, result.refreshToken);
        setCsrfCookie(res, csrfToken);

        responseData.csrfToken = csrfToken;
    } else {
        responseData.refreshToken = result.refreshToken;
    }

    return res.status(statusCode).json({
        success: true,
        data: responseData,
    });
};

exports.register = catchAsync(async (req, res) => {
    const result = await authService.register(req.body);

    return res.status(201).json({
        success: true,
        data: result,
    });
});

exports.login = catchAsync(async (req, res) => {
    const clientType = req.get("x-client-type");
    const deviceInfo = req.get("user-agent") || "Unknown device";
    const ipAddress = req.ip;

    const result = await authService.login(req.body, deviceInfo, ipAddress);

    return sendAuthResponse(res, result, clientType);
});

exports.googleLogin = catchAsync(async (req, res) => {
    const clientType = req.get("x-client-type");
    const deviceInfo = req.get("user-agent") || "Unknown device";
    const ipAddress = req.ip;

    const result = await authService.googleLogin(
        req.body.idToken,
        deviceInfo,
        ipAddress
    );

    return sendAuthResponse(res, result, clientType);
});

exports.refresh = catchAsync(async (req, res) => {
    const clientType = req.get("x-client-type");
    const refreshToken = clientType === "web"? req.cookies?.refreshToken: req.body.refreshToken;
    const result = await authService.refresh(refreshToken);

    return sendAuthResponse(res, result, clientType);
});

exports.logout = catchAsync(async (req, res) => {
    const refreshToken = req.cookies?.refreshToken;

    if (refreshToken) {
        await authService.logout(refreshToken);
    }

    clearAuthCookies(res);

    return res.status(200).json({
        success: true,
        data: { message: "Logged out successfully" },
    });
});

exports.forgotPassword = catchAsync(async (req, res) => {
    const result = await authService.forgotPassword(req.body.email);

    return res.status(200).json({
        success: true,
        data: result,
    });
});

exports.verifyResetOtp = catchAsync(async (req, res) => {
    const { email, otp } = req.body;

    const result = await authService.verifyResetOtp(email, otp);

    return res.status(200).json({
        success: true,
        data: result,
    });
});

exports.resetPassword = catchAsync(async (req, res) => {
    const { email, otp, newPassword } = req.body;

    const result = await authService.resetPassword(
        email,
        otp,
        newPassword
    );

    return res.status(200).json({
        success: true,
        data: result,
    });
});

exports.activateOwnerAccount = catchAsync(async (req, res) => {
    const result = await authService.activateOwnerAccount(
        req.body.token,
        req.body.newPassword
    );

    return res.status(200).json({
        success: true,
        data: result,
    });
});

exports.resendOwnerActivationToken = catchAsync(async (req, res) => {
    const result = await authService.resendOwnerActivationToken(req.body.email);

    return res.status(200).json({
        success: true,
        data: result,
    });
});
