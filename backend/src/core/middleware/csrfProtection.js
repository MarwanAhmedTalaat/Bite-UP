const AppError = require("../utils/AppError");
const csrf = require("../utils/csrf");

const allowedOrigins = (process.env.CLIENT_ORIGINS || "")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);

module.exports = (req, res, next) => {
    const refreshToken = req.cookies?.refreshToken;

    if (!refreshToken) return next();
    
    const origin = req.get("origin");

    if (!origin || !allowedOrigins.includes(origin)) return next(new AppError(403, "Invalid request origin"));

    const csrfCookie = req.cookies?.csrfToken;
    const csrfHeader = req.get("x-csrf-token");

    if (!csrfCookie || !csrfHeader) return next(new AppError(403, "CSRF token is missing"));
    
    const expectedToken = csrf.generateCsrfToken(refreshToken);
    const validCookie = csrf.safeCompare(csrfCookie,expectedToken)
    const validHeader = csrf.safeCompare(csrfHeader,expectedToken);

    if (!validCookie || !validHeader) return next(new AppError(403, "Invalid CSRF token"));
    

    next();
};
