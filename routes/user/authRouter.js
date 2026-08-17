import express from 'express';
import passport from 'passport';
import * as authController from '../../controllers/user/auth/auth.controller.js';
import { redirectIfLoggedIn } from '../../middlewares/auth.js';

const router = express.Router();

router.get('/', authController.getHomePage);

/* ------------------ GOOGLE OAUTH ------------------ */
router.get(
  "/google",
  passport.authenticate("google", { scope: ["profile", "email"] })
);

router.get(
  "/auth/google/callback",
  passport.authenticate("google", { failureRedirect: "/login" }),
  authController.googleAuth
);

router.get('/login', redirectIfLoggedIn, authController.getLoginPage);
router.post('/login', authController.postLogin);
router.get('/signup', redirectIfLoggedIn, authController.getSignPage);
router.post('/signup', authController.postSignup);

router.get('/signup-verify', redirectIfLoggedIn, authController.getSignupOtp);
router.post('/signup-verify', authController.postSignupOtp);
router.post('/resend-otp', authController.resendOtp);

router.get('/forgot-password', redirectIfLoggedIn, authController.getForgotPage);
router.post('/forgot-password', authController.forgotPassword);
router.post('/forgot-verify', authController.verifyForgotOtp);

router.get('/reset-password', redirectIfLoggedIn, authController.getResetPasswordPage);
router.post('/reset-password', authController.resetPassword);

router.get('/logout', authController.logout);

export default router;