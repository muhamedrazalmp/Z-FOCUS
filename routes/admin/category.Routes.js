import express from "express";
import * as categoryController from "../../controllers/admin/category.Controller.js";
import { ensureAdmin } from "../../middlewares/auth.js";
import { upload } from "../../config/multer.js";

const router = express.Router();

router.get(
    "/categories",
    ensureAdmin,
    categoryController.getCategories
);

router.get(
    "/categories/:id",
    ensureAdmin,
    categoryController.getCategoryById
);

router.post(
    "/categories",
    ensureAdmin,
    upload.single("image"),
    categoryController.createCategory
);

router.put(
    "/categories/:id",
    ensureAdmin,
    upload.single("image"),
    categoryController.updateCategory
);

router.patch(
    "/categories/:id/toggle-status",
    ensureAdmin,
    categoryController.toogleCategoryStatus
);

router.delete(
    "/categories/:id",
    ensureAdmin,
    categoryController.deleteCategory
);

export default router;