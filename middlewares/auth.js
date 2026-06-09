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

      // destroy login session first
      req.session.user = null;

      // passport logout
      req.logout((err) => {
        if (err) {
          console.log(err);
          return next(err);
        }

        // clear cookie
        res.clearCookie("connect.sid");

        // set flash AFTER logout
        req.flash("error", "Your account has been blocked by admin");

        return res.redirect("/login");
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
  if (req.session && req.session.isAdmin === true) {
    return next();
  }
  return res.redirect('/admin');
};


export const setLoginState = (req, res, next) => {
  res.locals.isLoggedIn = !!req.session.user;
  res.locals.userName = req.session.userName || null;
  res.locals.isAdmin = !!req.session.isAdmin;
  next();
};

export const redirectIfAdmin = (req, res, next) => {
  if (req.session && req.session.isAdmin) {
    return res.redirect('/admin/dashboard');
  }
  next();
};


