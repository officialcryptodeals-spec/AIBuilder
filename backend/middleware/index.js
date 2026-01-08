const { logger, requestLogger } = require('./logger');
const { validate, rules, handleValidationErrors, schemas } = require('./validation');
const {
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
} = require('./errorHandler');
const { authenticate, optionalAuth, authorize, generateTokens, verifyRefreshToken, checkBlacklist, tokenBlacklist } = require('./auth');

module.exports = {
  // Logger
  logger,
  requestLogger,
  
  // Validation
  validate,
  rules,
  handleValidationErrors,
  schemas,
  
  // Error handling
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
  formatErrorResponse,
  
  // Authentication
  authenticate,
  optionalAuth,
  authorize,
  generateTokens,
  verifyRefreshToken,
  checkBlacklist,
  tokenBlacklist
};

