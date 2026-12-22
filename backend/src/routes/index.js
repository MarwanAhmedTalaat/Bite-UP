const express = require('express');
const router = express.Router();
const userRoutes = require('../modules/user/user.routes.js');
const authRoutes = require('../modules/auth/auth.routes.js');
const sessionRoutes = require('../modules/session/session.routes.js');
const restaurantApplicationRoutes = require('../modules/restaurant-application/restaurantApplication.routes.js');
const restaurantRoutes = require('../modules/restaurant/restaurant.routes.js');
const restaurantStaffRoutes = require('../modules/restaurant-staff/restaurantStaff.routes.js');
const menuRoutes = require('../modules/menu/menu.routes.js');
const offerRoutes = require('../modules/offer/offer.routes.js');
const cartRoutes = require('../modules/cart/cart.routes.js');
const orderRoutes = require('../modules/order/order.routes.js');
const reviewRoutes = require('../modules/review/review.routes.js');
const ownerDashboardRoutes = require('../modules/owner-dashboard/ownerDashboard.routes.js');
const adminDashboardRoutes = require('../modules/admin-dashboard/adminDashboard.routes.js');
const notificationRoutes = require('../modules/notification/notification.routes.js');
router.use("/users", userRoutes)
router.use("/auth", authRoutes)
router.use("/sessions", sessionRoutes)
router.use("/restaurant-applications", restaurantApplicationRoutes)
router.use("/restaurants", restaurantRoutes)
router.use("/restaurants/:restaurantId/staff", restaurantStaffRoutes)
router.use("/restaurants/:restaurantId/menu", menuRoutes)
router.use("/restaurants/:restaurantId/offers", offerRoutes)
router.use("/restaurants/:restaurantId/cart", cartRoutes)
router.use("/orders", orderRoutes.customerRouter)
router.use("/restaurants/:restaurantId/orders", orderRoutes)
router.use("/restaurants/:restaurantId/reviews", reviewRoutes)
router.use("/restaurants/:restaurantId/dashboard", ownerDashboardRoutes)
router.use("/admin/dashboard", adminDashboardRoutes)
router.use("/notifications", notificationRoutes)

module.exports = router;