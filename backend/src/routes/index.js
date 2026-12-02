const express = require('express');
const router = express.Router();
const userRoutes = require('../modules/user/user.routes.js');
const authRoutes = require('../modules/auth/auth.routes.js');
const sessionRoutes = require('../modules/session/session.routes.js');
router.use("/users", userRoutes)
router.use("/auth", authRoutes)
router.use("/sessions", sessionRoutes)

module.exports = router;