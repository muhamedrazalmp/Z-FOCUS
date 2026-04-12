import handleError from '../../../utils/handleError.js';
import User from '../../../models/userschema.js';
import * as service from '../../../service/user/auth.service.js';
import * as render from './auth.render.controller.js'; // your render file

// ================= HOME =================
export const getHomePage = async (req, res) => {
  try {
    const userId = req.session.user?.id || req.user?._id;

    if (!userId) {
      return res.redirect('/login');
    }

    const user = await User.findById(userId);

    if (!user || user.isBlocked) {
      delete req.session.user      

      res.clearCookie('connect.sid');
      return res.redirect('/user/login');
    }

    render.renderHome(req, res);

  } catch (error) {
    res.render("user/error/pageNotfound")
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
      req.flash('error', 'Access denied');
      return res.redirect('/login');
    }

    if (!user.isEmailVerified) {
      req.flash('error', 'Please verify your email before login');
      return res.redirect('/login');
    }

    req.session.user = {
      id: user._id,
      email: user.email,
      role: user.role || 'user'
    };

    req.flash('success', 'Logged in successfully');
    res.redirect('/');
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

    if (password !== confirmPassword) {
      req.flash('error', 'Confirm password does not match');
      return res.redirect('/signup');
    }

    let user = await User.findOne({ email });

    if (!user) {
      user = await service.createUser(username, email, password);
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
    console.log('User exist', user)
    if (!user) {
      req.flash('error', 'Session expired. Please sign up again.');
      return res.redirect('/signup');
    }
    render.renderSignupVerify(req, res, user.email);
  } catch (error) {
    handleError(res, error, 'user/error/pageNotfound');
  }
};

export const postSignupOtp = async (req, res) => {
  try {
    const { otp } = req.body;
    const userId = req.session.userId
    console.log("user", userId);

    const verified = await service.verifyOtp(userId, otp);
    if (!verified) {
      req.flash('error', 'Invalid or expired OTP');
      return res.redirect('/signup-verify');
    }
    delete req.session.userId;
    req.flash('success', 'Email verified successfully! Please login.');
    res.redirect('/login');
  } catch (error) {
    handleError(res, error, '/signup-verify');
  }
};

// ================= RESEND OTP =================
export const resendOtp = async (req, res) => {
  try {
    const user = await User.findById(req.session.userId);
    if (!user) return res.redirect('/signup');

    await service.resendOtpForUser(user._id, user.email, user.username);
    render.renderSignupVerify(req, res, user.email);
  } catch (error) {
    handleError(res, error, '/signup-verify');
  }
};

// ================= FORGOT PASSWORD =================
export const getForgotPage = (req, res) => {
  try {
    render.renderForgot(req, res);
  } catch (error) {
    handleError(res, error, '/forgot');
  }
};

export const forgotPassword = async (req, res) => {
  try {
    const { email } = req.body;
    const user = await service.forgotPasswordOtp(email, email);
    if (!user) {
      req.flash('error', 'User not existing');
      return res.redirect('/forgot');
    }

    if (user.isBlocked) {
      req.flash('error', 'This account is Blocked');
      return res.redirect('/forgot');
    }

    render.renderForgotVerify(req, res, user.email);
  } catch (error) {
    handleError(res, error, '/forgot');
  }
};

// ================= RESET PASSWORD =================
export const resetPassword = async (req, res) => {
  try {
    const { email, password, confirmPassword } = req.body;
    if (password !== confirmPassword) {
      req.flash('error', 'Password mismatch');
      return res.redirect('/forgot');
    }

    const user = await User.findOne({ email });
    if (!user) return res.redirect('/forgot');

    await service.resetUserPassword(user, password);
    req.flash('success', 'Password reset successfully');
    res.redirect('/login');
  } catch (error) {
    handleError(res, error, '/forgot');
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

    delete req.session.user

    res.clearCookie('connect.sid');
    res.redirect('/');
  } catch (error) {
    handleError(res, error, 'user/error/pageNotfound');
  }
};
