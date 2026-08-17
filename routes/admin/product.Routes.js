import express from "express";
import * as productController from "../../controllers/admin/product.Controller.js";
import { ensureAdmin } from "../../middlewares/auth.js";
import { upload } from "../../config/multer.js";

const router = express.Router();

router.get(
    "/products",
    ensureAdmin,
    productController.getProducts
);

router.post(
    "/products/add",
    ensureAdmin,
    upload.any(),
    productController.createProduct
);

router.get(
    "/products/:id/edit",
    ensureAdmin,
    productController.getEditProduct
);

router.get(
    "/products/:id/json",
    ensureAdmin,
    productController.getProduct
);

router.put(
    "/products/:id",
    ensureAdmin,
    upload.any(),
    productController.updateProduct
);

router.patch(
    "/products/:id/toggle-status",
    ensureAdmin,
    productController.toogleProductStatus
);

router.delete(
    "/products/:id",
    ensureAdmin,
    productController.deleteProduct
);

router.get(
    "/products/:id/offer",
    ensureAdmin,
    productController.getProductOffer
);

router.post(
    "/products/:id/offer",
    ensureAdmin,
    productController.addProductOffer
);

router.delete(
    "/products/:id/offer",
    ensureAdmin,
    productController.removeProductOffer
);

export default router;