const express = require("express");
const controller = require("./restaurantApplication.controller");
const validate = require("../../core/middleware/Validation");
const authMiddleware = require("../../core/middleware/auth.middleware");
const {
    applicationDraftLimiter,
    documentUploadLimiter,
} = require("../../core/middleware/rateLimit");
const {
    createDraftSchema,
    rejectApplicationSchema,
} = require("./restaurantApplication.validation");

const router = express.Router();

router.post(
    "/",
    applicationDraftLimiter,
    validate(createDraftSchema),
    controller.createGuestDraft
);
router.post(
    "/mine",
    authMiddleware.protect,
    applicationDraftLimiter,
    validate(createDraftSchema),
    controller.createAuthenticatedDraft
);
router.get("/mine", authMiddleware.protect, controller.getMyApplications);

router.post(
    "/:applicationId/uploads/:documentId/presign",
    authMiddleware.optionalProtect,
    documentUploadLimiter,
    controller.createDocumentUploadUrl
);
router.post(
    "/:applicationId/submit",
    authMiddleware.optionalProtect,
    controller.submitApplication
);
router.delete(
    "/:applicationId/draft",
    authMiddleware.optionalProtect,
    controller.deleteDraft
);

router.get(
    "/admin",
    authMiddleware.protect,
    authMiddleware.restrictTo("admin"),
    controller.listApplications
);
router.get(
    "/admin/:applicationId",
    authMiddleware.protect,
    authMiddleware.restrictTo("admin"),
    controller.getApplication
);
router.post(
    "/admin/:applicationId/documents/:documentId/download-url",
    authMiddleware.protect,
    authMiddleware.restrictTo("admin"),
    controller.createDocumentDownloadUrl
);
router.post(
    "/admin/:applicationId/approve",
    authMiddleware.protect,
    authMiddleware.restrictTo("admin"),
    controller.approveApplication
);
router.post(
    "/admin/:applicationId/reject",
    authMiddleware.protect,
    authMiddleware.restrictTo("admin"),
    validate(rejectApplicationSchema),
    controller.rejectApplication
);

module.exports = router;
