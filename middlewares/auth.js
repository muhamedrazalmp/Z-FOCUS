import User from "../models/userschema.js";

export const ensureAuth = async (req, res, next) => {
  try {
    if (!req.session.user && !req.user) {
      req.flash("error", "Please login to access this page");
      return res.redirect("/login");
    }

    const userId = req.session.user?.id || req.user?._id;
    const user = await User.findById(userId);

    if (!user || user.isBlocked) {
      req.flash("error", "Your account has been blocked by admin");

      req.logout((err) => {
        if (err) console.log(err);

        req.session.destroy((err) => {
          if (err) console.log(err);
          res.clearCookie("zfocus.sid");
          return res.redirect("/login");
        });
      });
      return;
    }

    next();
  } catch (error) {
    console.log(error);
    res.redirect("/login");
  }
};

export const ensureAdmin = (req, res, next) => {
  if (req.session?.admin) {
    return next();
  }
  return res.redirect('/admin');
};

export const setLoginState = (req, res, next) => {
  res.locals.isLoggedIn = !!req.session.user;
  res.locals.userName = req.session.user?.username || null;
  res.locals.isAdmin = !!req.session.admin;
  next();
};

export const redirectIfAdmin = (req, res, next) => {
  if (req.session?.admin) {
    return res.redirect('/admin/dashboard');
  }
  next();
};

export const redirectIfLoggedIn = (req, res, next) => {
  if (req.session?.user) {
    return res.redirect('/');
  }
  next();
};