import express from 'express';
import * as adminController from '../../controllers/admin/adminController.js';
import { ensureAdmin } from '../../middlewares/auth.js';
import { upload } from '../../config/multer.js';

const router = express.Router();

router.get('/', adminController.showLoginPage);
router.post('/', adminController.login );

router.get('/customers', ensureAdmin, adminController.showCustomers);
router.patch('/customers/toggle-block/:id', ensureAdmin, adminController.toggleBlockCustomer);
router.delete('/customers/delete/:id', ensureAdmin, adminController.deleteCustomer);

router.get('/edit-customer/:id', ensureAdmin, adminController.showEditCustomer);
router.post('/edit-customer/:id', ensureAdmin, adminController.updateCustomer);

router.get("/categories",ensureAdmin, adminController.loadCategory);
router.get("/categories/:id",ensureAdmin, adminController.getCategory);
router.post("/categories", upload.single("image"),ensureAdmin, adminController.createCategory);
router.put("/categories/:id", upload.single("image"),ensureAdmin, adminController.updateCategory);
router.patch("/categories/:id/toggle-status",ensureAdmin, adminController.toggleCategoryStatus);
router.delete("/categories/:id",ensureAdmin, adminController.deleteCategory);

router.get('/products', ensureAdmin, adminController.showProducts);
router.post('/products/add',ensureAdmin,upload.any(),adminController.addProduct);

router.get('/products/:id/edit', ensureAdmin, adminController.showEditProduct);
router.get('/products/:id/json', ensureAdmin, adminController.getProductJson);

router.put('/products/:id',  ensureAdmin, upload.any(), adminController.editProduct);
router.patch('/products/:id/toggle-status', ensureAdmin, adminController.toggleProductStatus);

router.delete('/products/:id',  ensureAdmin,  adminController.deleteProduct);

router.get('/orders', ensureAdmin, adminController.showOrders);
router.patch('/orders/:id/status', ensureAdmin, adminController.updateOrderStatus);
router.patch('/orders/:id/cancel', ensureAdmin, adminController.cancelOrder);
router.get('/orders/:id', ensureAdmin, adminController.viewOrder);
router.get('/orders/:id/print', ensureAdmin, adminController.printOrder);
router.get('/orders/export/csv', ensureAdmin, adminController.exportOrdersCSV);
router.post('/orders/bulk-update', ensureAdmin, adminController.bulkUpdateStatus);

// Refund Page
router.get('/refunds', ensureAdmin, adminController.getRefundRequests);
router.get('/refunds/api', ensureAdmin, adminController.getRefundsAPI);
router.patch('/refunds/:id/status', ensureAdmin, adminController.updateRefundStatus);

//Coupon 
router.get('/coupons', ensureAdmin,adminController.getCouponsPage);

router.post('/coupons/add', ensureAdmin, adminController.addCoupon);
router.put('/coupons/:id', ensureAdmin,adminController.editCoupon);
router.delete('/coupons/:id', ensureAdmin,adminController.deleteCoupon);

router.get("/sales-report",ensureAdmin, adminController.getSalesReport);

router.get("/dashboard",ensureAdmin, adminController.getAdminDashboard);

export default router;
