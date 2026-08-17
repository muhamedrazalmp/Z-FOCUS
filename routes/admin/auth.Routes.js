import express from "express";
import * as authController from "../../controllers/admin/auth.Controller.js";
import { ensureAdmin ,redirectIfAdmin } from "../../middlewares/auth.js";

const router = express.Router();

router.get("/", redirectIfAdmin, authController.renderLoginPage);
router.post("/", authController.login);

router.post("/logout", ensureAdmin, authController.logout);

export default router;