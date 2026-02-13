const handleError = (res, error, redirectPath = '/') => {
  console.error('Error occurred:', error);
  
  // Log full error for debugging
  if (error.stack) {
    console.error('Stack trace:', error.stack);
  }
  
  // If redirect path is provided, redirect with flash message
  if (redirectPath && !redirectPath.includes('500')) {
    // Only works if you have flash middleware
    if (res.req && res.req.flash) {
      res.req.flash('error', 'An error occurred. Please try again.');
    }
    return res.redirect(redirectPath);
  }
  
  // Otherwise render error page
  res.status(500).render('user/error/pageNotfound', {
    message: 'Something went wrong. Please try again later.'
  });
};

export default handleError;