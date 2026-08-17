import express from "express";
import * as dashboardController from '../../controllers/admin/dashboard.Controller.js';
import { ensureAdmin } from '../../middlewares/auth.js';

const router = express.Router();

// Dashboard routes
router.get('/dashboard', ensureAdmin, dashboardController.getDashboard);

// ===== SALES REPORT EXPORT ROUTES =====
router.get('/sales-report', ensureAdmin, dashboardController.getSalesReport);
router.get('/sales-report/excel', ensureAdmin, dashboardController.exportSalesReportExcel);
router.get('/sales-report/pdf', ensureAdmin, dashboardController.exportSalesReportPDF);

export default router;