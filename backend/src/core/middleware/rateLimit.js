const rateLimit = require("express-rate-limit")

const RATE_LIMITS = Object.freeze({
    global: Object.freeze({
        windowMs: 15 * 60 * 1000,
        max: 1000,
        message: "Too many requests, please try again later"
    }),
    auth: Object.freeze({
        windowMs: 15 * 60 * 1000,
        max: 30,
        message: "Too many authentication attempts, please try again later"
    }),
    passwordReset: Object.freeze({
        windowMs: 15 * 60 * 1000,
        max: 10,
        message: "Too many password reset requests, please try again later"
    }),
    ownerActivation: Object.freeze({
        windowMs: 15 * 60 * 1000,
        max: 5,
        message: "Too many activation requests, please try again later"
    }),
    applicationDraft: Object.freeze({
        windowMs: 60 * 60 * 1000,
        max: 5,
        message: "Too many application drafts, please try again later"
    }),
    documentUpload: Object.freeze({
        windowMs: 15 * 60 * 1000,
        max: 30,
        message: "Too many upload requests, please try again later"
    })
})

const createRateLimiter = (options) => {
    const config = options || {}
    return rateLimit({
        windowMs: config.windowMs,
        max: config.max,
        statusCode: 429,
        message: {
            success: false,
            message: config.message || RATE_LIMITS.global.message
        },
        standardHeaders: true,
        legacyHeaders: false,
        skip: (req) => req.method === "OPTIONS"
    })
}

const limiter = createRateLimiter(RATE_LIMITS.global)
const authLimiter = createRateLimiter(RATE_LIMITS.auth)
const passwordResetLimiter = createRateLimiter(RATE_LIMITS.passwordReset)
const ownerActivationLimiter = createRateLimiter(RATE_LIMITS.ownerActivation)
const applicationDraftLimiter = createRateLimiter(RATE_LIMITS.applicationDraft)
const documentUploadLimiter = createRateLimiter(RATE_LIMITS.documentUpload)

module.exports = limiter
module.exports.createRateLimiter = createRateLimiter
module.exports.RATE_LIMITS = RATE_LIMITS
module.exports.authLimiter = authLimiter
module.exports.passwordResetLimiter = passwordResetLimiter
module.exports.ownerActivationLimiter = ownerActivationLimiter
module.exports.applicationDraftLimiter = applicationDraftLimiter
module.exports.documentUploadLimiter = documentUploadLimiter
