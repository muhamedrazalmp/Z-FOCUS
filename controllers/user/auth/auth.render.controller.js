export const renderHome = (req, res) => {
  res.render('user/home/land', {
    isLoggedIn: req.session.user ? true : false
  });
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
