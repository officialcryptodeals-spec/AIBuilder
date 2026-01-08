/**
 * Enhanced Rate Limiter with Headers
 * Provides proper rate limit tracking with X-RateLimit-* headers
 */

const rateLimit = require('express-rate-limit');
const { RateLimitError } = require('./errorHandler');
const { logger } = require('./logger');

// In-memory store for rate limit counts (use Redis in production)
const rateLimitStore = new Map();

/**
 * Create rate limiter with proper headers
 */
function createRateLimiter(options = {}) {
  const {
    windowMs = 15 * 60 * 1000,
    max = 100,
    message,
    keyGenerator,
    skipFailedRequests = false,
    skipSuccessfulRequests = false,
    skip = () => false,
    handler
  } = options;

  // Create custom store for tracking
  const customStore = {
    increment: async (key) => {
      const now = Date.now();
      const windowStart = Math.floor(now / windowMs) * windowMs;
      const windowKey = `${key}:${windowStart}`;
      
      if (!rateLimitStore.has(windowKey)) {
        rateLimitStore.set(windowKey, { count: 0, resetTime: windowStart + windowMs });
      }
      
      const entry = rateLimitStore.get(windowKey);
      entry.count++;
      
      return {
        totalHits: entry.count,
        resetTime: entry.resetTime
      };
    },
    decrement: async (key) => {
      // Decrement not implemented for this store
    },
    resetKey: async (key) => {
      // Reset not implemented
    },
    get: async (key) => {
      const now = Date.now();
      const windowStart = Math.floor(now / windowMs) * windowMs;
      const windowKey = `${key}:${windowStart}`;
      
      const entry = rateLimitStore.get(windowKey);
      if (!entry) {
        return { totalHits: 0, resetTime: windowStart + windowMs };
      }
      
      return {
        totalHits: entry.count,
        resetTime: entry.resetTime
      };
    },
    resetAll: () => {
      rateLimitStore.clear();
    }
  };

  return rateLimit({
    windowMs,
    max,
    message: message || {
      error: 'Too many requests',
      code: 'RATE_LIMIT',
      message: 'You have exceeded the rate limit. Please try again later.',
      retryAfter: Math.ceil(windowMs / 1000)
    },
    standardHeaders: true,
    draftHeaders: 'rack-rate-limit',
    store: customStore,
    keyGenerator: keyGenerator || ((req) => req.ip),
    skipFailedRequests,
    skipSuccessfulRequests,
    skip,
    handler: handler || ((req, res, next, options) => {
      logger.warn('Rate limit exceeded', {
        ip: req.ip,
        path: req.path,
        method: req.method
      });
      res.status(options.statusCode).json(options.message);
    })
  });
}

// General API rate limiter with headers
const apiLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 100, // 100 requests per 15 minutes
  message: {
    error: 'Too many requests',
    code: 'RATE_LIMIT',
    message: 'You have exceeded the API rate limit. Please try again later.',
    retryAfter: 900 // seconds
  }
});

// Stricter limiter for authentication endpoints
const authLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 10, // 10 attempts per 15 minutes
  skipSuccessfulRequests: true, // Don't count successful logins
  message: {
    error: 'Too many authentication attempts',
    code: 'AUTH_RATE_LIMIT',
    message: 'Too many login attempts. Please try again in 15 minutes.',
    retryAfter: 900
  }
});

// Very strict limiter for password reset
const passwordResetLimiter = createRateLimiter({
  windowMs: 60 * 60 * 1000, // 1 hour
  max: 3, // 3 requests per hour
  message: {
    error: 'Too many password reset requests',
    code: 'PWR_RESET_RATE_LIMIT',
    message: 'Too many password reset requests. Please try again in an hour.',
    retryAfter: 3600
  }
});

// API request limiter per user (when authenticated)
const userApiLimiter = createRateLimiter({
  windowMs: 60 * 1000, // 1 minute
  max: 60, // 60 requests per minute per user
  keyGenerator: (req) => req.userId || req.ip,
  message: {
    error: 'Too many requests',
    code: 'USER_RATE_LIMIT',
    message: 'You have exceeded your request limit. Please slow down.',
    retryAfter: 60
  }
});

// File upload limiter
const uploadLimiter = createRateLimiter({
  windowMs: 60 * 60 * 1000, // 1 hour
  max: 50, // 50 uploads per hour
  message: {
    error: 'Too many file uploads',
    code: 'UPLOAD_RATE_LIMIT',
    message: 'Upload limit reached. Please try again later.',
    retryAfter: 3600
  }
});

// Search/Complex query limiter (lower limit for expensive operations)
const complexQueryLimiter = createRateLimiter({
  windowMs: 60 * 1000, // 1 minute
  max: 20, // 20 complex queries per minute
  keyGenerator: (req) => req.userId || req.ip,
  message: {
    error: 'Too many complex queries',
    code: 'COMPLEX_QUERY_LIMIT',
    message: 'Complex query limit reached. Please try again later.',
    retryAfter: 60
  }
});

// Get current rate limit status for a request
const getRateLimitStatus = (req) => {
  const key = req.userId || req.ip;
  const now = Date.now();
  const windowMs = 15 * 60 * 1000;
  const windowStart = Math.floor(now / windowMs) * windowMs;
  const windowKey = `${key}:${windowStart}`;
  
  const entry = rateLimitStore.get(windowKey);
  if (!entry) {
    return {
      limit: 100,
      remaining: 100,
      resetTime: windowStart + windowMs,
      remainingSeconds: Math.ceil((windowStart + windowMs - now) / 1000)
    };
  }
  
  return {
    limit: 100,
    remaining: Math.max(0, 100 - entry.count),
    resetTime: entry.resetTime,
    remainingSeconds: Math.ceil((entry.resetTime - now) / 1000)
  };
};

// Middleware to add rate limit headers to all responses
const rateLimitHeaders = (req, res, next) => {
  const status = getRateLimitStatus(req);
  
  res.setHeader('X-RateLimit-Limit', status.limit);
  res.setHeader('X-RateLimit-Remaining', status.remaining);
  res.setHeader('X-RateLimit-Reset', Math.ceil(status.resetTime / 1000));
  res.setHeader('X-RateLimit-Window-Seconds', 900); // 15 minutes in seconds
  
  next();
};

// Clean up expired entries periodically
setInterval(() => {
  const now = Date.now();
  for (const [key, entry] of rateLimitStore.entries()) {
    if (entry.resetTime < now) {
      rateLimitStore.delete(key);
    }
  }
}, 60 * 1000); // Clean every minute

module.exports = {
  createRateLimiter,
  apiLimiter,
  authLimiter,
  passwordResetLimiter,
  userApiLimiter,
  uploadLimiter,
  complexQueryLimiter,
  rateLimitHeaders,
  getRateLimitStatus,
  rateLimitStore
};

