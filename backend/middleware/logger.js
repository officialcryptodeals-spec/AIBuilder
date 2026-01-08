/**
 * Production-Ready Logger with File Rotation and Monitoring
 * - Structured JSON logging
 * - File rotation with size limits
 * - Log levels with color in development
 * - Exception and rejection handlers
 * - Log rotation for Docker/K8s environments
 */

const winston = require('winston');
const path = require('path');
const fs = require('fs');
const { format } = require('logform');

// Ensure logs directory exists
const logsDir = process.env.LOGS_DIR || path.join(__dirname, '../logs');
if (!fs.existsSync(logsDir)) {
  fs.mkdirSync(logsDir, { recursive: true });
}

// Custom format for JSON logging in production
const jsonFormat = format.combine(
  format.timestamp({ format: 'YYYY-MM-DDTHH:mm:ss.SSSZ' }),
  format.errors({ stack: true }),
  format.json()
);

// Custom format for human-readable logging in development
const devFormat = format.combine(
  format.timestamp({ format: 'YYYY-MM-DD HH:mm:ss' }),
  format.errors({ stack: true }),
  format.printf(({ timestamp, level, message, ...meta }) => {
    const metaStr = Object.keys(meta).length ? JSON.stringify(meta, null, 2) : '';
    const colorize = format.colorize();
    return `${colorize.colorize(level, `[${timestamp}] ${level.toUpperCase()}:`)} ${message} ${metaStr}`;
  })
);

// Determine log format based on environment
const isProduction = process.env.NODE_ENV === 'production';
const logFormat = isProduction ? jsonFormat : devFormat;

// Create transports based on environment
const transports = [];

// Console transport (always enabled)
transports.push(
  new winston.transports.Console({
    format: isProduction
      ? format.combine(
          format.colorize(),
          jsonFormat
        )
      : devFormat,
    level: process.env.LOG_LEVEL || 'info'
  })
);

// File transport for errors (always enabled)
transports.push(
  new winston.transports.File({
    filename: path.join(logsDir, 'error.log'),
    level: 'error',
    maxsize: 10 * 1024 * 1024, // 10MB
    maxFiles: 10,
    tailable: true,
    zippedArchive: true
  })
);

// File transport for all logs
transports.push(
  new winston.transports.File({
    filename: path.join(logsDir, 'combined.log'),
    maxsize: 10 * 1024 * 1024, // 10MB
    maxFiles: 10,
    tailable: true,
    zippedArchive: true
  })
);

// HTTP access log (for API monitoring)
transports.push(
  new winston.transports.File({
    filename: path.join(logsDir, 'access.log'),
    level: 'http',
    maxsize: 10 * 1024 * 1024, // 10MB
    maxFiles: 10,
    tailable: true,
    zippedArchive: true
  })
);

// Security events log
transports.push(
  new winston.transports.File({
    filename: path.join(logsDir, 'security.log'),
    level: 'warn',
    maxsize: 10 * 1024 * 1024, // 10MB
    maxFiles: 10,
    tailable: true,
    zippedArchive: true
  })
);

// Create logger instance
const logger = winston.createLogger({
  level: process.env.LOG_LEVEL || 'info',
  format: logFormat,
  defaultMeta: {
    service: 'aibuilder-backend',
    environment: process.env.NODE_ENV || 'development',
    version: process.env.npm_package_version || '2.0.0',
    instance: process.env.INSTANCE_ID || require('uuid').v4()
  },
  transports,
  
  // Exception handlers
  exceptionHandlers: [
    new winston.transports.File({
      filename: path.join(logsDir, 'exceptions.log'),
      maxsize: 10 * 1024 * 1024,
      maxFiles: 5
    })
  ],
  
  // Rejection handlers
  rejectionHandlers: [
    new winston.transports.File({
      filename: path.join(logsDir, 'rejections.log'),
      maxsize: 10 * 1024 * 1024,
      maxFiles: 5
    })
  ]
});

// Add HTTP method for access logging
logger.http = (message, meta = {}) => {
  logger.info(message, { ...meta, type: 'access' });
};

// Security logging method
logger.security = (message, meta = {}) => {
  logger.warn(message, { ...meta, type: 'security' });
};

// Performance logging method
logger.performance = (operation, duration, meta = {}) => {
  logger.info(`Performance: ${operation}`, {
    ...meta,
    type: 'performance',
    durationMs: duration,
    operation
  });
};

// Structured logging helper for metrics
logger.metrics = (metrics) => {
  logger.info('Metrics', { type: 'metrics', ...metrics });
};

// Request logging with standard format
const requestLogger = (req, res, next) => {
  const start = Date.now();
  
  // Capture response
  const originalSend = res.send;
  res.send = function(body) {
    res.send = originalSend;
    res.body = body;
    return res.send(body);
  };
  
  res.on('finish', () => {
    const duration = Date.now() - start;
    const logData = {
      method: req.method,
      url: req.originalUrl || req.url,
      status: res.statusCode,
      duration: `${duration}ms`,
      durationMs: duration,
      userId: req.userId || 'anonymous',
      ip: req.ip || req.connection?.remoteAddress,
      userAgent: req.get('User-Agent'),
      requestId: req.requestId,
      type: 'request'
    };
    
    // Add response size if available
    if (res.body) {
      logData.responseSize = Buffer.byteLength(
        typeof res.body === 'string' ? res.body : JSON.stringify(res.body),
        'utf8'
      );
    }
    
    // Log based on status code
    if (res.statusCode >= 500) {
      logger.error('Request failed', logData);
    } else if (res.statusCode >= 400) {
      logger.warn('Request client error', logData);
    } else {
      logger.http('Request completed', logData);
    }
  });
  
  next();
};

// Audit logging for important actions
logger.audit = (action, userId, details = {}) => {
  logger.info(`Audit: ${action}`, {
    type: 'audit',
    action,
    userId,
    timestamp: new Date().toISOString(),
    ...details
  });
};

// Create a child logger with default metadata
logger.child = (defaultMeta) => {
  return logger.child(defaultMeta);
};

// Log error with full context
logger.logError = (error, context = {}) => {
  logger.error('Error occurred', {
    type: 'error',
    message: error.message,
    stack: error.stack,
    code: error.code,
    statusCode: error.statusCode,
    ...context
  });
};

// Handle unhandled promise rejections
process.on('unhandledRejection', (reason, promise) => {
  logger.error('Unhandled Promise Rejection', {
    type: 'unhandled_rejection',
    reason: reason?.message || reason,
    stack: reason?.stack,
    promise: promise.toString()
  });
});

// Handle uncaught exceptions
process.on('uncaughtException', (error) => {
  logger.error('Uncaught Exception', {
    type: 'uncaught_exception',
    message: error.message,
    stack: error.stack
  });
  process.exit(1);
});

// Log process warnings
process.on('warning', (warning) => {
  logger.warn('Process Warning', {
    type: 'process_warning',
    message: warning.message,
    stack: warning.stack,
    name: warning.name
  });
});

// Log memory usage periodically in production
if (isProduction) {
  setInterval(() => {
    const memUsage = process.memoryUsage();
    logger.metrics({
      memory: {
        heapUsed: Math.round(memUsage.heapUsed / 1024 / 1024),
        heapTotal: Math.round(memUsage.heapTotal / 1024 / 1024),
        external: Math.round(memUsage.external / 1024 / 1024),
        unit: 'MB'
      },
      uptime: Math.round(process.uptime())
    });
  }, 60000); // Every minute
}

module.exports = { logger, requestLogger };

