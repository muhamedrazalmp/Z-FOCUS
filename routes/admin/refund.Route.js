import express from "express";
import * as refundController from '../../controllers/admin/refund.Controller.js';
import { ensureAdmin } from '../../middlewares/auth.js';

const router = express.Router();

// Refund routes
router.get('/refunds', ensureAdmin, refundController.getRefunds);
router.get('/refunds/api', ensureAdmin, refundController.getRefundsApi);
router.patch('/refunds/:id/status', ensureAdmin, refundController.updateRefundStatus);

export default router;