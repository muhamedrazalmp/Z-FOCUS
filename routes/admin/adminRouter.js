import express from "express";
import authRoutes from "./auth.Routes.js";
import categoryRoutes from "./category.Routes.js";
import couponRoutes from "./coupon.Route.js";
import customerRoutes from "./customers.Routes.js";
import orderRoutes from "./orders.Route.js";
import productRoutes from "./product.Routes.js";
import refundRoutes from "./refund.Route.js";
import dashboardRoutes from "./dashboard.Route.js";

const router = express.Router();

router.use("/", authRoutes);
router.use("/", categoryRoutes);
router.use("/", couponRoutes);
router.use("/", customerRoutes);
router.use("/", orderRoutes);
router.use("/", productRoutes);
router.use("/", refundRoutes);
router.use("/", dashboardRoutes);


export default router;