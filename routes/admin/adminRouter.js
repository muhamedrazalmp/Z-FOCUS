import express from 'express';
import { login, showLoginPage, logout, showCustomers, toggleBlockCustomer, deleteCustomer, showEditCustomer, updateCustomer } from '../../controllers/admin/adminController.js';
import { ensureAdmin } from '../../middlewares/auth.js';

const router = express.Router();

router.get('/', showLoginPage);
router.post('/', login);

router.get('/customers', ensureAdmin, showCustomers);
router.patch('/customers/toggle-block/:id', ensureAdmin, toggleBlockCustomer);
router.delete('/customers/delete/:id', ensureAdmin, deleteCustomer);

router.get('/customers/edit/:id',ensureAdmin,showEditCustomer);
router.post('/customers/edit/:id',ensureAdmin,updateCustomer);

export default router;
