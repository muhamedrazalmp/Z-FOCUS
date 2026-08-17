import express from "express";
import * as couponController from '../../controllers/admin/coupon.Controller.js';
import { ensureAdmin } from '../../middlewares/auth.js';

const router = express.Router();

// Coupon routes
router.get('/coupons', ensureAdmin, couponController.getCoupon);
router.post('/coupons/add', ensureAdmin, couponController.createCoupon);
router.put('/coupons/:id', ensureAdmin, couponController.updateCoupon);
router.delete('/coupons/:id', ensureAdmin, couponController.deleteCoupon);

export default router;