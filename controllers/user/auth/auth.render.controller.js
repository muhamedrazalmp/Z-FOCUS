import Product from '../../../models/products.js';
import Category from '../../../models/category.js';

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

    res.render("user/home/land", {
      isLoggedIn: req.session.user ? true : false,
      categories,
      products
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

export const renderSignupVerify = (req, res, email) => {
  res.render('user/Auth/signup-verify', {
    email,
    title: 'Verify Email | Z-FOCUS'
  });
};

export const renderForgot = (req, res) => {
  res.render('user/Auth/forgot');
};

export const renderForgotVerify = (req, res, email) => {
  res.render('user/Auth/forgot-verify', { email });
};
