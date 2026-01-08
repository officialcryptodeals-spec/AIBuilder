require('dotenv').config();
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const compression = require('compression');
const path = require('path');
const { v4: uuidv4 } = require('uuid');

// Import custom middleware
const { logger, requestLogger } = require('./middleware/logger');
const { errorHandler, notFoundHandler, trustProxy } = require('./middleware/errorHandler');
const { apiLimiter, authLimiter, userApiLimiter } = require('./middleware/rateLimiter');

// Import routes
const authRoutes = require('./routes/auth');
const projectRoutes = require('./routes/projects');
const codeRoutes = require('./routes/code');
const deployRoutes = require('./routes/deploy');

const app = express();
const PORT = process.env.PORT || 3001;

// Trust proxy for accurate IP addresses
app.set('trust proxy', 1);

// Security middleware
app.use(helmet({
  crossOriginResourcePolicy: { policy: "cross-origin" },
  contentSecurityPolicy: false
}));

// Compression for responses
app.use(compression());

// CORS configuration
app.use(cors({
  origin: process.env.CORS_ORIGIN || '*',
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Request-ID'],
  credentials: true,
  maxAge: 86400 // 24 hours
}));

// Request ID middleware
app.use((req, res, next) => {
  req.requestId = req.headers['x-request-id'] || uuidv4();
  res.setHeader('X-Request-ID', req.requestId);
  next();
});

// Body parsing with increased limits
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ limit: '50mb', extended: true, parameterLimit: 50000 }));

// Request logging
app.use(requestLogger);

// Health check endpoint (rate limited)
app.get('/health', apiLimiter, (req, res) => {
  res.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    version: process.env.npm_package_version || '2.0.0',
    requestId: req.requestId
  });
});

// API info endpoint
app.get('/api', (req, res) => {
  res.json({
    name: 'AI Builder API',
    version: '2.0.0',
    endpoints: {
      auth: '/api/auth',
      projects: '/api/projects',
      code: '/api/code',
      deploy: '/api/deploy'
    },
    documentation: '/api/docs',
    health: '/health'
  });
});

// API routes with rate limiting
app.use('/api/auth', authLimiter, authRoutes);
app.use('/api/projects', apiLimiter, userApiLimiter, projectRoutes);
app.use('/api/code', apiLimiter, userApiLimiter, codeRoutes);
app.use('/api/deploy', apiLimiter, userApiLimiter, deployRoutes);

// 404 handler
app.use(notFoundHandler);

// Global error handler
app.use(errorHandler);

// Start server
app.listen(PORT, () => {
  logger.info(`🚀 AI Builder Backend running on port ${PORT}`);
  logger.info(`📍 Health check: http://localhost:${PORT}/health`);
  logger.info(`🔗 API info: http://localhost:${PORT}/api`);
  logger.info(`🔒 Security: Helmet, CORS, Rate limiting enabled`);
  logger.info(`📦 Compression: Gzip enabled`);
});

module.exports = app;
