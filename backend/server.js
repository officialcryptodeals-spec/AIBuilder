/**
 * Production-Ready Server Configuration
 * - HTTPS/TLS support
 * - Graceful shutdown handling
 * - Rate limit headers
 * - Security headers
 * - Request timeout handling
 */

require('dotenv').config();
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const compression = require('compression');
const path = require('path');
const fs = require('fs');
const https = require('https');
const http = require('http');

// Import custom middleware
const { logger, requestLogger } = require('./middleware/logger');
const { errorHandler, notFoundHandler, trustProxy } = require('./middleware/errorHandler');
const { apiLimiter, authLimiter, userApiLimiter, passwordResetLimiter } = require('./middleware/rateLimiter');
const { init: initRedis, isRedisAvailable } = require('./services/redis');
const { init: initEnvironment, getConfig } = require('./config/environment');

// Import routes
const authRoutes = require('./routes/auth');
const projectRoutes = require('./routes/projects');
const codeRoutes = require('./routes/code');
const deployRoutes = require('./routes/deploy');

const app = express();
const config = getConfig();
const PORT = config.server.port;
const NODE_ENV = config.server.nodeEnv;

// Trust proxy for accurate IP addresses behind load balancers
app.set('trust proxy', 1);

// Security middleware with production-grade headers
app.use(helmet({
  // Security headers
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com", "https://cdn.jsdelivr.net"],
      fontSrc: ["'self'", "https://fonts.gstatic.com", "https://cdn.jsdelivr.net"],
      scriptSrc: ["'self'", "'unsafe-inline'", "'unsafe-eval'", "https://cdn.jsdelivr.net"],
      imgSrc: ["'self'", "data:", "https:", "blob:"],
      connectSrc: ["'self'", "https://api.vercel.com", "https://api.expo.dev"],
      frameSrc: ["'self'"],
      objectSrc: ["'none'"],
      baseUri: ["'self'"],
      formAction: ["'self'"],
      upgradeInsecureRequests: NODE_ENV === 'production' ? [] : null
    }
  },
  crossOriginEmbedderPolicy: false,
  crossOriginResourcePolicy: { policy: "cross-origin" },
  crossOriginOpenerPolicy: { policy: "same-origin" },
  dnsPrefetchControl: { allow: false },
  frameguard: { action: 'sameorigin' },
  hidePoweredBy: true,
  hsts: {
    maxAge: 31536000,
    includeSubDomains: true,
    preload: true
  },
  ieNoOpen: true,
  noSniff: true,
  permittedCrossDomainPolicies: { permittedPolicies: "none" },
  referrerPolicy: { policy: "strict-origin-when-cross-origin" },
  xssFilter: true
}));

// Request timeout middleware
const requestTimeout = config.server.requestTimeout;
app.use((req, res, next) => {
  // Set timeout headers
  res.setHeader('X-Timeout-Headers', 'set');
  
  // Abort request if it takes too long
  const timeoutId = setTimeout(() => {
    if (!res.headersSent) {
      res.status(408).json({
        error: 'Request timeout',
        code: 'REQUEST_TIMEOUT',
        message: 'The request took too long to process',
        timestamp: new Date().toISOString()
      });
    }
  }, requestTimeout);
  
  res.on('finish', () => clearTimeout(timeoutId));
  res.on('close', () => clearTimeout(timeoutId));
  
  next();
});

// Compression for responses
app.use(compression());

// CORS configuration with proper validation
app.use(cors({
  origin: (origin, callback) => {
    // Allow requests with no origin (mobile apps, curl, etc)
    if (!origin) return callback(null, true);
    
    const allowedOrigins = config.cors.origin;
    
    // In development, allow all
    if (NODE_ENV !== 'production') {
      return callback(null, true);
    }
    
    // Check if origin is allowed
    if (allowedOrigins.includes(origin) || allowedOrigins.includes('*')) {
      callback(null, true);
    } else {
      logger.warn('CORS rejected origin', { origin });
      callback(new Error('Not allowed by CORS'));
    }
  },
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Request-ID', 'X-Requested-With'],
  exposedHeaders: ['X-Request-ID', 'X-RateLimit-Limit', 'X-RateLimit-Remaining', 'X-RateLimit-Reset'],
  credentials: true,
  maxAge: 86400 // 24 hours
}));

// Body parsing with security limits
app.use(express.json({ 
  limit: '10mb',
  verify: (req, res, buf) => {
    req.rawBody = buf.toString();
  }
}));
app.use(express.urlencoded({ 
  limit: '10mb',
  extended: true,
  parameterLimit: 10000
}));

// Request logging with structured format
app.use(requestLogger);

// Add request ID and rate limit headers to all responses
app.use((req, res, next) => {
  const start = Date.now();
  
  // Add request ID
  const { v4: uuidv4 } = require('uuid');
  req.requestId = req.headers['x-request-id'] || uuidv4();
  res.setHeader('X-Request-ID', req.requestId);
  
  // Add rate limit headers (will be updated by rate limiter)
  res.setHeader('X-RateLimit-Limit', '100');
  res.setHeader('X-RateLimit-Remaining', '100');
  res.setHeader('X-RateLimit-Reset', Math.ceil(Date.now() / 1000 + 900));
  
  // Log request completion
  res.on('finish', () => {
    const duration = Date.now() - start;
    const logData = {
      requestId: req.requestId,
      method: req.method,
      url: req.originalUrl,
      status: res.statusCode,
      duration: `${duration}ms`,
      userId: req.userId || 'anonymous',
      ip: req.ip,
      userAgent: req.get('User-Agent')
    };
    
    if (res.statusCode >= 400) {
      logger.warn('Request completed with error', logData);
    } else {
      logger.info('Request completed', logData);
    }
  });
  
  next();
});

// Health check endpoint (no rate limiting for load balancers)
app.get('/health', (req, res) => {
  res.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    version: process.env.npm_package_version || '2.0.0',
    requestId: req.requestId,
    environment: NODE_ENV,
    uptime: process.uptime(),
    memory: process.memoryUsage(),
    redis: isRedisAvailable()
  });
});

// Readiness check (for Kubernetes)
app.get('/ready', async (req, res) => {
  try {
    // Check database connection
    const pool = require('./db');
    await pool.query('SELECT 1');
    
    res.json({
      status: 'ready',
      timestamp: new Date().toISOString(),
      checks: {
        database: 'ok',
        redis: isRedisAvailable() ? 'ok' : 'degraded'
      }
    });
  } catch (error) {
    res.status(503).json({
      status: 'not ready',
      timestamp: new Date().toISOString(),
      error: error.message
    });
  }
});

// Liveness check (for Kubernetes)
app.get('/live', (req, res) => {
  res.json({
    status: 'alive',
    timestamp: new Date().toISOString()
  });
});

// API info endpoint
app.get('/api', (req, res) => {
  res.json({
    name: 'AI Builder API',
    version: '2.0.0',
    environment: NODE_ENV,
    endpoints: {
      auth: '/api/auth',
      projects: '/api/projects',
      code: '/api/code',
      deploy: '/api/deploy'
    },
    documentation: '/api/docs',
    health: '/health',
    ready: '/ready',
    live: '/live'
  });
});

// API routes with rate limiting and proper headers
app.use('/api/auth', authLimiter, authRoutes);
app.use('/api/projects', apiLimiter, userApiLimiter, projectRoutes);
app.use('/api/code', apiLimiter, userApiLimiter, codeRoutes);
app.use('/api/deploy', apiLimiter, userApiLimiter, deployRoutes);

// 404 handler
app.use(notFoundHandler);

// Global error handler
app.use(errorHandler);

// Create HTTP server
const createServer = () => {
  let server;
  
  if (NODE_ENV === 'production' && process.env.HTTPS_KEY && process.env.HTTPS_CERT) {
    // HTTPS server
    const httpsOptions = {
      key: fs.readFileSync(process.env.HTTPS_KEY),
      cert: fs.readFileSync(process.env.HTTPS_CERT),
      ca: process.env.HTTPS_CA ? fs.readFileSync(process.env.HTTPS_CA) : undefined,
      minVersion: 'TLSv1.2',
      ciphers: 'ECDHE-RSA-AES128-GCM-SHA256:ECDHE-RSA-AES256-GCM-SHA384',
      honorCipherOrder: true
    };
    
    server = https.createServer(httpsOptions, app);
    logger.info('🔒 HTTPS server configured');
  } else {
    // HTTP server
    server = http.createServer(app);
    if (NODE_ENV === 'production') {
      logger.warn('⚠️  Running in production without HTTPS - not recommended!');
    }
  }
  
  return server;
};

// Graceful shutdown handling
const gracefulShutdown = async (signal) => {
  logger.info(`${signal} received. Starting graceful shutdown...`);
  
  // Stop accepting new connections
  server.close(async () => {
    logger.info('HTTP server closed');
    
    try {
      // Close database connections
      const pool = require('./db');
      await pool.end();
      logger.info('Database connections closed');
      
      // Close Redis connections
      const { closeRedis } = require('./services/redis');
      await closeRedis();
      logger.info('Redis connections closed');
      
      logger.info('Graceful shutdown complete');
      process.exit(0);
    } catch (error) {
      logger.error('Error during shutdown', { error: error.message });
      process.exit(1);
    }
  });
  
  // Force shutdown after 30 seconds
  setTimeout(() => {
    logger.error('Forced shutdown after timeout');
    process.exit(1);
  }, 30000);
};

// Start server
async function startServer() {
  try {
    // Initialize environment validation
    const envResult = initEnvironment();
    if (!envResult.isValid && NODE_ENV === 'production') {
      throw new Error('Environment validation failed');
    }
    
    // Initialize Redis
    await initRedis();
    
    // Create server
    const server = createServer();
    
    // Setup signal handlers for graceful shutdown
    process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
    process.on('SIGINT', () => gracefulShutdown('SIGINT'));
    
    // Handle uncaught exceptions
    process.on('uncaughtException', (error) => {
      logger.error('Uncaught exception', { error: error.message, stack: error.stack });
      gracefulShutdown('uncaughtException');
    });
    
    process.on('unhandledRejection', (reason, promise) => {
      logger.error('Unhandled rejection', { reason: reason?.message || reason });
    });
    
    // Start listening
    server.listen(PORT, () => {
      const protocol = NODE_ENV === 'production' && process.env.HTTPS_KEY ? 'https' : 'http';
      logger.info(`🚀 AI Builder Backend running on port ${PORT}`);
      logger.info(`📍 Health check: ${protocol}://localhost:${PORT}/health`);
      logger.info(`📍 API info: ${protocol}://localhost:${PORT}/api`);
      logger.info(`📍 Readiness: ${protocol}://localhost:${PORT}/ready`);
      logger.info(`🔒 Security: Helmet, CORS, Rate limiting enabled`);
      logger.info(`📦 Compression: Gzip enabled`);
      logger.info(`🗄️  Redis: ${isRedisAvailable() ? 'Connected' : 'Using in-memory storage'}`);
      logger.info(`🌍 Environment: ${NODE_ENV}`);
    });
    
    return server;
  } catch (error) {
    logger.error('Failed to start server', { error: error.message, stack: error.stack });
    process.exit(1);
  }
}

// Export for testing
module.exports = { app, startServer, createServer };

// Start server if run directly
if (require.main === module) {
  startServer();
}

