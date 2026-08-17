import express from "express";
import * as customerController from "../../controllers/admin/customer.Controller.js";
import { ensureAdmin } from "../../middlewares/auth.js";


const router = express.Router();

router.get(
    "/customers",
    ensureAdmin,
    customerController.getCustomers
);

router.patch(
    "/customers/toggle-block/:id",
    ensureAdmin,
    customerController.toogleCustomerStatus
);

router.delete(
    "/customers/delete/:id",
    ensureAdmin,
    customerController.deleteCustomer
);

router.get(
    "/edit-customer/:id",
    ensureAdmin,
    customerController.getEditCustomers
);

router.post(
    "/edit-customer/:id",
    ensureAdmin,
    customerController.updateCustomers
);




export default router;