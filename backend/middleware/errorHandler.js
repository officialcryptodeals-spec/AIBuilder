const { logger } = require('./logger');

// Custom error classes
class AppError extends Error {
  constructor(message, statusCode, code = 'INTERNAL_ERROR') {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
    this.isOperational = true;
    Error.captureStackTrace(this, this.constructor);
  }
}

class ValidationError extends AppError {
  constructor(message, details = []) {
    super(message, 400, 'VALIDATION_ERROR');
    this.details = details;
  }
}

class AuthenticationError extends AppError {
  constructor(message = 'Authentication required') {
    super(message, 401, 'AUTH_ERROR');
  }
}

class AuthorizationError extends AppError {
  constructor(message = 'Access denied') {
    super(message, 403, 'FORBIDDEN');
  }
}

class NotFoundError extends AppError {
  constructor(resource = 'Resource') {
    super(`${resource} not found`, 404, 'NOT_FOUND');
  }
}

class ConflictError extends AppError {
  constructor(message = 'Resource already exists') {
    super(message, 409, 'CONFLICT');
  }
}

class RateLimitError extends AppError {
  constructor(message = 'Too many requests') {
    super(message, 429, 'RATE_LIMIT');
  }
}

// Async handler wrapper to catch async errors
const asyncHandler = (fn) => (req, res, next) => {
  Promise.resolve(fn(req, res, next)).catch(next);
};

// Error response formatter
const formatErrorResponse = (error, includeStack = false) => {
  const response = {
    error: error.message || 'Internal server error',
    code: error.code || 'INTERNAL_ERROR',
    timestamp: new Date().toISOString()
  };
  
  if (error.details) {
    response.details = error.details;
  }
  
  if (error.statusCode && error.statusCode < 500) {
    response.message = error.message;
  }
  
  if (process.env.NODE_ENV === 'development' || includeStack) {
    response.stack = error.stack;
  }
  
  return response;
};

// Main error handler middleware
const errorHandler = (err, req, res, next) => {
  // Log the error
  if (err.statusCode && err.statusCode < 500) {
    logger.warn('Client error', {
      error: err.message,
      code: err.code,
      statusCode: err.statusCode,
      path: req.path,
      method: req.method,
      userId: req.userId
    });
  } else {
    logger.error('Server error', {
      error: err.message,
      code: err.code,
      stack: err.stack,
      path: req.path,
      method: req.method,
      userId: req.userId
    });
  }
  
  // Handle specific error types
  if (err.code === 'ECONNREFUSED') {
    return res.status(503).json({
      error: 'Service temporarily unavailable',
      code: 'SERVICE_UNAVAILABLE',
      message: 'Database connection failed',
      timestamp: new Date().toISOString()
    });
  }
  
  if (err.code === '23505') { // PostgreSQL unique violation
    return res.status(409).json({
      error: 'Resource already exists',
      code: 'CONFLICT',
      message: 'A record with this value already exists',
      timestamp: new Date().toISOString()
    });
  }
  
  if (err.code === '23503') { // PostgreSQL foreign key violation
    return res.status(400).json({
      error: 'Invalid reference',
      code: 'INVALID_REFERENCE',
      message: 'Referenced resource does not exist',
      timestamp: new Date().toISOString()
    });
  }
  
  // Default error response
  const statusCode = err.statusCode || 500;
  const response = formatErrorResponse(err, process.env.NODE_ENV === 'development');
  
  res.status(statusCode).json(response);
};

// 404 handler for unmatched routes
const notFoundHandler = (req, res) => {
  res.status(404).json({
    error: 'Route not found',
    code: 'NOT_FOUND',
    path: req.originalUrl,
    method: req.method,
    timestamp: new Date().toISOString()
  });
};

// Trust proxy for accurate IP addresses behind load balancers
const trustProxy = (req, res, next) => {
  req.ip = req.ip || req.connection.remoteAddress;
  next();
};

module.exports = {
  AppError,
  ValidationError,
  AuthenticationError,
  AuthorizationError,
  NotFoundError,
  ConflictError,
  RateLimitError,
  asyncHandler,
  errorHandler,
  notFoundHandler,
  trustProxy,
  formatErrorResponse
};

