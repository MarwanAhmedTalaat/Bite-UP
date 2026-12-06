const rateLimit = require("express-rate-limit")
const limiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 100,
    message: {
        success: false,
        message: "Too many requests, please try again later"
    },
    standardHeaders: true,
    legacyHeaders: false
})

const ownerActivationLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 5,
    message: {
        success: false,
        message: "Too many activation requests, please try again later",
    },
    standardHeaders: true,
    legacyHeaders: false,
});

const applicationDraftLimiter = rateLimit({
    windowMs: 60 * 60 * 1000,
    max: 5,
    message: {
        success: false,
        message: "Too many application drafts, please try again later",
    },
    standardHeaders: true,
    legacyHeaders: false,
});

const documentUploadLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 30,
    message: {
        success: false,
        message: "Too many upload requests, please try again later",
    },
    standardHeaders: true,
    legacyHeaders: false,
});

module.exports = limiter;
module.exports.ownerActivationLimiter = ownerActivationLimiter;
module.exports.applicationDraftLimiter = applicationDraftLimiter;
module.exports.documentUploadLimiter = documentUploadLimiter;