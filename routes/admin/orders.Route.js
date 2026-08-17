import express from "express";
import * as orderController from "../../controllers/admin/order.Controller.js"
import { ensureAdmin } from '../../middlewares/auth.js';

const router = express.Router();

router.get('/orders', ensureAdmin, orderController.getOrders);
router.get('/orders/:id', ensureAdmin, orderController.getOrderById);
router.get('/orders/:id/print', ensureAdmin, orderController.printOrder);
router.patch('/orders/:id/status', ensureAdmin, orderController.updateOrderStatus);
router.patch('/orders/:id/cancel', ensureAdmin, orderController.cancelOrder);
router.patch('/orders/:orderId/items/:itemId/status', ensureAdmin, orderController.updateOrderItemStatus);
router.patch('/orders/:orderId/items/:itemId/cancel', ensureAdmin, orderController.cancelOrderItem);
router.post('/orders/bulk-update', ensureAdmin, orderController.bulkUpdateStatus);
router.get('/orders/export/csv', ensureAdmin, orderController.exportOrdersCSV);

export default router;