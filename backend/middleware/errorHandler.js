// ============================================
// DebtFlow — Global Error Handler
// ============================================
const logger = require('../utils/logger');

/**
 * Centralized error handling middleware.
 * Catches all unhandled errors and returns safe responses.
 */
function errorHandler(err, req, res, _next) {
  // Log the full error internally
  logger.error('Unhandled error', {
    message: err.message,
    stack: err.stack,
    path: req.path,
    method: req.method,
    userId: req.user?.id,
  });

  // Determine status code
  const statusCode = err.statusCode || 500;

  // Never leak internal error details to the client
  const response = {
    success: false,
    message: statusCode === 500
      ? 'An unexpected error occurred. Please try again later.'
      : err.message || 'Something went wrong.',
  };

  // Add error code if available
  if (err.code) {
    response.code = err.code;
  }

  res.status(statusCode).json(response);
}

/**
 * Handle 404 — Route not found
 */
function notFoundHandler(req, res) {
  res.status(404).json({
    success: false,
    message: `Route ${req.method} ${req.path} not found.`,
  });
}

/**
 * Create an application error with status code
 */
class AppError extends Error {
  constructor(message, statusCode = 500, code = null) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    Error.captureStackTrace(this, this.constructor);
  }
}

module.exports = { errorHandler, notFoundHandler, AppError };
