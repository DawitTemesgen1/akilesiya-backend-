const ApiError = require('../utils/ApiError');

/**
 * Enterprise centralized error handler middleware.
 * Ensures consistent JSON responses and protects stack traces in production.
 */
const errorHandler = (err, req, res, next) => {
  let error = err;

  // If error is not an instance of ApiError, normalize it
  if (!(error instanceof ApiError)) {
    const statusCode = error.statusCode || 500;
    const message = error.message || 'Internal Server Error';
    error = new ApiError(statusCode, message, error?.errors || [], err.stack);
  }

  const response = {
    success: false,
    statusCode: error.statusCode,
    message: error.message,
    errors: error.errors,
    ...(process.env.NODE_ENV === 'development' ? { stack: error.stack } : {}),
  };

  if (process.env.NODE_ENV !== 'test') {
    console.error(`❌ [${req.method} ${req.originalUrl}] Error:`, error.message);
  }

  return res.status(error.statusCode).json(response);
};

module.exports = errorHandler;

