const express = require("express");
const controller = require("./notification.controller");
const authMiddleware = require("../../core/middleware/auth.middleware");

const router = express.Router();

router.get("/", authMiddleware.protect, controller.listNotifications);
router.patch("/read-all", authMiddleware.protect, controller.markAllNotificationsRead);
router.patch("/:id/read", authMiddleware.protect, controller.markNotificationRead);

module.exports = router;
