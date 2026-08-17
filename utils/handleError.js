import { STATUS_CODES, STATUS_MESSAGES } from "./statusCodes.js";

const handleError = (res, error, options = {}) => {
  const {
    redirectPath = null,
    statusCode = STATUS_CODES.INTERNAL_SERVER_ERROR,
    message = STATUS_MESSAGES.INTERNAL_ERROR
  } = options;

  console.error('Error occurred:', error);

  if (error.stack) {
    console.error('Stack trace:', error.stack);
  }

  if (redirectPath && res.req && res.req.flash) {
    res.req.flash('error', message);
    return res.redirect(redirectPath);
  }

  return res.status(statusCode).render('user/error/pageNotfound', {
    message
  });
};

export default handleError;