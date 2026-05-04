import express from 'express';
import passport from 'passport';
import * as authController from '../controllers/user/auth/auth.controller.js';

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

router.get('/login', authController.getLoginPage);
router.post('/login', authController.postLogin);
router.get('/signup', authController.getSignPage);
router.post('/signup', authController.postSignup);

router.get('/signup-verify', authController.getSignupOtp);
router.post('/signup-verify', authController.postSignupOtp);
router.post('/resend-otp', authController.resendOtp);


router.get('/forgot-password', authController.getForgotPage)
router.post('/forgot-password', authController.forgotPassword)
router.post('/forgot-verify', authController.verifyForgotOtp);

router.get('/reset-password', authController.getResetPasswordPage);
router.post('/reset-password', authController.resetPassword);



router.get('/logout', authController.logout);


export default router;
