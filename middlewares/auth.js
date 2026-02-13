export const ensureAuth = (req, res, next) => {
  if (req.isAuthenticated()) return next();
  if (req.session.user || req.user) {
    return next();
  }
  req.flash('error', 'Please login to access this page');
  res.redirect('/login');
};

export const ensureAdmin = (req, res, next) => {
    if (req.session && req.session.isAdmin) {
        return next();
    }
    req.flash('error', 'Admin access required');
    return res.redirect('/admin/login');
};


export const setLoginState = (req, res, next) => {
  res.locals.isLoggedIn = !!req.session.userId;
  res.locals.userName = req.session.userName || null;
  res.locals.isAdmin = !!req.session.isAdmin;
  next(); // 
};

export const redirectIfAdmin = (req, res, next) => {
  if (req.session && req.session.isAdmin) {
    return res.redirect('/admin/customers');
  }
  next();
};


