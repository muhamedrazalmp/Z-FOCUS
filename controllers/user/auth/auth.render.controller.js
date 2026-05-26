import Product from '../../../models/products.js';
import Category from '../../../models/category.js';

import Review from '../../../models/reviewModel.js';

export const renderHome = async (req, res) => {
  try {
    const categories = await Category.find({
      isActive: true,
      isDeleted: false,
    }).limit(4);

    const products = await Product.find({
      isActive: true,
      isDeleted: false,
      isBlocked: false,
      isFeatured: true
    })
      .populate("category")
      .sort({ createdAt: -1 })
      .limit(8);

    const reviews = await Review.find()
      .sort({ helpfulCount: -1, createdAt: -1 })
      .limit(3)
      .lean();

    res.render("user/home/land", {
      isLoggedIn: req.session.user ? true : false,
      categories,
      products,
      reviews
    });

  } catch (error) {
    console.log(error);
    res.render("user/error/pageNotfound");
  }
};

export const renderLogin = (req, res) => {
  res.render('user/Auth/login');
};

export const renderSignup = (req, res) => {
  res.render('user/Auth/signup');
};

export const renderSignupVerify = (req, res, email, expiresAt, messages = {}) => {
  res.render('user/Auth/signup-verify', {
    email,
    expiresAt,
    title: 'Verify Email | Z-FOCUS',
    messages
  });
};

export const renderForgot = (req, res, messages = {}) => {
  res.render('user/Auth/forgot', { messages });
};

export const renderForgotVerify = (req, res, email, messages = {}) => {
  res.render('user/Auth/forgot-verify', { email, messages });
};

export const renderResetPassword = (req, res, email, messages = {}) => {
  res.render('user/Auth/reset-password', { email, messages });
};