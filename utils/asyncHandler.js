/**
 * Higher-order wrapper to catch errors in async route handlers
 * and pass them automatically to Express next() error middleware.
 */
const asyncHandler = (requestHandler) => {
  return (req, res, next) => {
    Promise.resolve(requestHandler(req, res, next)).catch((err) => next(err));
  };
};

module.exports = asyncHandler;

