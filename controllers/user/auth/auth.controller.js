import handleError from '../../../utils/handleError.js';
import User from '../../../models/userschema.js';
import * as service from '../../../service/user/auth.service.js';
import * as render from './auth.render.controller.js'; // your render file
import UserOtp from '../../../models/UserOtp.js';
import bcrypt from 'bcrypt';
import { generateReferralCode } from '../userController.js';
import { creditWallet } from '../userController.js';

// ================= HOME =================
export const getHomePage = async (req, res) => {
  try {
    const userId = req.session.user?.id || req.user?._id;

    let user = null;

    if (userId) {
      user = await User.findById(userId);

      if (!user || user.isBlocked) {
        delete req.session.user;
        res.clearCookie('connect.sid');
        user = null;
      }
    }

    render.renderHome(req, res);

  } catch (error) {
    res.render("user/error/pageNotfound");
  }
};


// ================= LOGIN =================
export const getLoginPage = async (req, res) => {
  try {
    render.renderLogin(req, res);
  } catch (error) {
    handleError(res, error, '/');
  }
};

export const postLogin = async (req, res) => {
  try {
    const { email, password } = req.body;

    if (!email || !password) {
      req.flash('error', 'Email and Password are required');
      return res.redirect('/login');
    }

    const user = await service.validateLogin(email, password);

    if (!user) {
      req.flash('error', 'Incorrect Email or Password');
      return res.redirect('/login');
    }

    if (user.isBlocked) {
      req.flash('error', 'Your account has been blocked');
      return res.redirect('/login');
    }

    if (!user.isEmailVerified) {
      req.flash('error', 'Please verify your email before login');
      return res.redirect('/login');
    }

    // IMPORTANT: create fresh session
    req.session.regenerate((err) => {
      if (err) {
        console.log(err);
        req.flash('error', 'Something went wrong');
        return res.redirect('/login');
      }

      req.session.user = {
        id: user._id,
        email: user.email,
        role: user.role || 'user'
      };

      req.flash('success', 'Logged in successfully');

      return res.redirect('/');
    });

  } catch (error) {
    handleError(res, error, '/');
  }
};

// ================= SIGNUP =================
export const getSignPage = async (req, res) => {
  try {
    render.renderSignup(req, res);
  } catch (error) {
    handleError(res, error, 'user/error/pageNotfound');
  }
};

export const postSignup = async (req, res) => {
  try {
    const { username, email, password, confirmPassword } = req.body;
    const referralCodeFromInput = req.body.referralCode; // From form input
    const referralCodeFromQuery = req.query.ref; // From URL ?ref=CODE

    if (password !== confirmPassword) {
      req.flash('error', 'Confirm password does not match');
      return res.redirect('/signup');
    }

    let user = await User.findOne({ email });

    if (!user) {
      // Create new user
      user = await service.createUser(username, email, password);
      
      // Generate referral code for the new user
      await generateReferralCode(user._id, username);

      user = await User.findById(user._id);
      
      // Check for referral code (from input or URL query)
      const referralCode = referralCodeFromInput || referralCodeFromQuery;
      
      if (referralCode) {
        const referrer = await User.findOne({ referralCode: referralCode.toUpperCase() });

        if (referrer && referrer._id.toString() !== user._id.toString()) {
          user.referredBy = referrer._id;
          user.hasAppliedReferral = true;
          await user.save();

          // ✅ Credit new user's wallet ₹200
          await creditWallet(user._id, 200, 'Welcome bonus - referral code applied');

          // ✅ Credit referrer's wallet ₹500
          await creditWallet(referrer._id, 500, `Referral bonus - ${user.username} joined using your code`);

          // ✅ Update referrer's count
          referrer.referredCount += 1;
          await referrer.save();
        }
      }
      
    } else if (!user.isEmailVerified) {
      await service.resetUserPassword(user, password);
      await service.createOtp(user._id, email);
      req.session.userId = user._id;
      req.flash('success', `OTP sent to your email: ${email}`);
      return res.redirect('/signup-verify');
    }

    req.session.userId = user._id;
    await service.createOtp(user._id, email);

    req.flash('success', `OTP sent to your email: ${email}`);
    res.redirect('/signup-verify');
  } catch (error) {
    handleError(res, error, '/signup');
  }
};

// ================= SIGNUP OTP =================
export const getSignupOtp = async (req, res) => {
  try {
    const user = await User.findById(req.session.userId);

    if (!user) {
      return res.render('user/Auth/signup-verify', {
        email: null,
        expiresAt: null,
        title: 'Verify Email | Z-FOCUS',
        messages: { error: ['Session expired. Please sign up again.'] }
      });
    }

    const otpData = await UserOtp.findOne({ user: user._id });

    if (!otpData) {
      return res.render('user/Auth/signup-verify', {
        email: user.email,
        expiresAt: null,
        title: 'Verify Email | Z-FOCUS',
        messages: { error: ['OTP not found. Please request again.'] }
      });
    }

    render.renderSignupVerify(
      req,
      res,
      user.email,
      otpData.expiresAt,
      {} // no messages
    );

  } catch (error) {
    handleError(res, error, 'user/error/pageNotfound');
  }
};

export const postSignupOtp = async (req, res) => {
  try {
    const { otp } = req.body;
    const userId = req.session.userId;

    const verified = await service.verifyOtp(userId, otp);

    if (!verified) {
      const user = await User.findById(userId);
      const otpData = await UserOtp.findOne({ user: userId });

      return res.render('user/Auth/signup-verify', {
        email: user?.email,
        expiresAt: otpData?.expiresAt,
        title: 'Verify Email | Z-FOCUS',
        messages: { error: ['Invalid or expired OTP'] }
      });
    }

    delete req.session.userId;

    return res.render('user/Auth/login', {
      email: null,
      expiresAt: null,
      title: 'Verify Email | Z-FOCUS',
      messages: { success: ['Email verified successfully! Please login.'] }
    });

  } catch (error) {
    handleError(res, error, '/signup-verify');
  }
};

// ================= RESEND OTP =================
export const resendOtp = async (req, res) => {
  try {
    const user = await User.findById(req.session.userId);
    if (!user) return res.redirect('/signup');

    await service.resendOtpForUser(user._id);

    const otpData = await UserOtp.findOne({ user: user._id });

    render.renderSignupVerify(
      req,
      res,
      user.email,
      otpData.expiresAt 
    );

  } catch (error) {
    handleError(res, error, '/signup-verify');
  }
};

// ================= FORGOT PASSWORD =================
export const getForgotPage = (req, res) => {
  try {
    render.renderForgot(req, res); 
  } catch (error) {
    handleError(res, error, '/forgot-password');
  }
};

export const forgotPassword = async (req, res) => {
  try {
    const { email } = req.body;

    const user = await service.forgotPasswordOtp(email, email);

    if (!user) {
      return res.render('user/Auth/forgot', {
        messages: { error: ['User not existing'] }
      });
    }

    if (user.isBlocked) {
      return res.render('user/Auth/forgot', {
        messages: { error: ['This account is Blocked'] }
      });
    }

    render.renderForgotVerify(req, res, user.email);

  } catch (error) {
    handleError(res, error, '/forgot-password');
  }
};

export const verifyForgotOtp = async (req, res) => {
  try {
    const { otp, email } = req.body;
    
    console.log('Verify OTP - Email:', email);
    console.log('Verify OTP - OTP:', otp);

    const user = await User.findOne({ email });

    if (!user) {
      return res.render('user/Auth/forgot', {
        messages: { error: ['User not found'] }
      });
    }

    const isValid = await service.verifyOtp(user._id, otp);

    if (!isValid) {
      return res.render('user/Auth/forgot-verify', {
        email,
        messages: { error: ['Invalid or expired OTP'] }
      });
    }

    // Store email in session
    req.session.resetEmail = email;
    console.log('Session stored with email:', req.session.resetEmail);
    
    // Redirect to reset password page
    return res.redirect('/reset-password');

  } catch (error) {
    console.log(error);
    handleError(res, error, '/forgot-password');
  }
};

// ================= RESET PASSWORD =================

export const getResetPasswordPage = (req, res) => {
  try {
    // Get email from session instead of query
    const email = req.session.resetEmail;
    
    console.log('GET reset-password page - email from session:', email);
    
    if (!email) {
      return res.redirect('/forgot-password');
    }
    
    render.renderResetPassword(req, res, email);
  } catch (error) {
    console.error('Error in getResetPasswordPage:', error);
    handleError(res, error, '/forgot-password');
  }
};

export const resetPassword = async (req, res) => {
  try {
    console.log('POST reset-password - Request body:', req.body);
    
    const { password, confirmPassword } = req.body;
    const email = req.session.resetEmail;

    console.log('Email from session:', email);

    if (!email) {
      console.log('No email in session');
      return res.redirect('/forgot-password');
    }

    if (!password || !confirmPassword) {
      return render.renderResetPassword(req, res, email, {
        messages: { error: ['Please fill in all password fields'] }
      });
    }

    if (password !== confirmPassword) {
      return render.renderResetPassword(req, res, email, {
        messages: { error: ['Password mismatch'] }
      });
    }

    const passwordRegex = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[@$!%*?&])[A-Za-z\d@$!%*?&]{8,}$/;
    if (!passwordRegex.test(password)) {
      return render.renderResetPassword(req, res, email, {
        messages: { error: ['Password must be at least 8 characters with uppercase, lowercase, number, and special character'] }
      });
    }

    const user = await User.findOne({ email });

    if (!user) {
      return render.renderResetPassword(req, res, email, {
        messages: { error: ['User not found'] }
      });
    }

    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(password, salt);
    
    user.password = hashedPassword;
    await user.save();
    
    console.log('Password updated successfully for user:', email);

    delete req.session.resetEmail;

    return res.render('user/Auth/login', {
      messages: { success: ['Password reset successfully. Please login.'] }
    });

  } catch (error) {
    console.error('Reset password error:', error);
    handleError(res, error, '/forgot-password');
  }
};

// ================= GOOGLE AUTH =================
export const googleAuth = async (req, res) => {
  try {
    let user = await User.findById(req.user._id);
    if (!user) return res.redirect('/login');

    if (user.isBlocked) {
      req.flash('error', 'This account is Blocked');
      return res.redirect('/login');
    }

    user = await service.handleGoogleAuth(user);

    req.session.user = {
      id: req.user._id,
      email: req.user.email,
      isVerified: user.isEmailVerified,
      isDeleted: user.isDeleted,
      isBlocked: user.isBlocked,
      referralCode: user.referralCode
    };

    res.redirect('/');
  } catch (error) {
    handleError(res, error, '/login');
  }
};

// ================= LOGOUT =================
export const logout = (req, res) => {
  try {
    req.logout((err) => {
      if (err) {
        console.log(err);
      }

      req.session.destroy((err) => {
        if (err) {
          console.log(err);
        }

        res.clearCookie('zfocus.sid');
        return res.redirect('/login');
      });
    });
  } catch (error) {
    handleError(res, error, 'user/error/pageNotfound');
  }
};
