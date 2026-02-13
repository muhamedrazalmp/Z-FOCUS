import express from 'express';
import passport from 'passport';
import {
  forgotPassword,
  getForgotPage,
  getLoginPage,
  getSignPage,
  getSignupOtp,
  logout,
  postLogin,
  postSignup,
  postSignupOtp,
  resendOtp,
  resetPassword,
  googleAuth,
  getHomePage
} from '../controllers/user/auth/auth.controller.js';  // <-- note the .js

const router = express.Router();

router.get('/', getHomePage);

/* ------------------ GOOGLE OAUTH ------------------ */
router.get(
  "/google",
  passport.authenticate("google", { scope: ["profile", "email"] })
);

router.get(
  "/auth/google/callback",
  passport.authenticate("google", { failureRedirect: "/login" }),
  googleAuth
);

router.get('/login',getLoginPage);
router.post('/login',postLogin);
router.get('/signup',getSignPage);
router.post('/signup',postSignup);

router.get('/signup-verify',getSignupOtp);
router.post('/signup-verify',postSignupOtp);
router.post('/resend-otp',resendOtp);


router.get('/forgot-password',getForgotPage)
router.post('/forgot-password',forgotPassword)

router.get('/reset',resetPassword)

router.get('/logout',logout);


export default router;
