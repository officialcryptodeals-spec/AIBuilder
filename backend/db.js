/**
 * Database Connection with Retry Logic and Health Checks
 * - Connection pooling with proper configuration
 * - Exponential backoff retry on connection failure
 * - Health check endpoint support
 * - Query timeout handling
 */

require('dotenv').config();
const { Pool } = require('pg');
const { logger } = require('../middleware/logger');
const { getConfig } = require('../config/environment');

const config = getConfig();

// Database configuration with production-ready settings
const poolConfig = {
  
  // Connection pool settings
  max: parseInt(process.env.DB_POOL_MAX) || 20, // Maximum number of clients
  min: parseInt(process.env.DB_POOL_MIN) || 2,  // Minimum number of clients
  idleTimeoutMillis: parseInt(process.env.DB_IDLE_TIMEOUT) || 30000, // 30 seconds
  connectionTimeoutMillis: parseInt(process.env.DB_CONNECTION_TIMEOUT) || 5000, // 5 seconds
  
  // Statement timeout for queries
  statement_timeout: parseInt(process.env.DB_STATEMENT_TIMEOUT) || 30000, // 30 seconds
  
  // Enable prepared statements for security
  prepare: true
};

// Apply connection settings (Connection String vs Individual Fields)
if (config.db.connectionString) {
  poolConfig.connectionString = config.db.connectionString;
} else {
  poolConfig.user = config.db.user;
  poolConfig.password = config.db.password;
  poolConfig.host = config.db.host;
  poolConfig.port = config.db.port;
  poolConfig.database = config.db.database;
}

if (config.db.ssl) {
  poolConfig.ssl = config.db.ssl;
}

// Create connection pool
const pool = new Pool(poolConfig);

// Track connection health
let isHealthy = false;
let lastHealthCheck = null;
let connectionRetries = 0;
const MAX_RETRIES = parseInt(process.env.DB_MAX_RETRIES) || 5;
const RETRY_DELAY_BASE = 1000; // Base delay in ms

/**
 * Execute a query with retry logic
 */
async function query(text, params = [], options = {}) {
  const start = Date.now();
  const maxRetries = options.maxRetries || MAX_RETRIES;
  let lastError;
  
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      const result = await pool.query(text, params);
      const duration = Date.now() - start;
      
      // Log slow queries in development
      if (duration > 1000) {
        logger.warn('Slow query detected', {
          text: text.substring(0, 100),
          duration: `${duration}ms`,
          attempt
        });
      }
      
      return result;
    } catch (error) {
      lastError = error;
      
      // Don't retry on client errors (validation, etc.)
      if (error.code && ['22P02', '23502', '23503', '23505'].includes(error.code)) {
        throw error;
      }
      
      // Retry on connection errors
      if (attempt < maxRetries) {
        const delay = RETRY_DELAY_BASE * Math.pow(2, attempt - 1);
        logger.warn(`Query failed, retrying in ${delay}ms`, {
          attempt,
          maxRetries,
          error: error.message,
          code: error.code
        });
        
        await new Promise(resolve => setTimeout(resolve, delay));
      }
    }
  }
  
  // All retries exhausted
  logger.error('Query failed after all retries', {
    text: text.substring(0, 100),
    attempts: maxRetries,
    error: lastError.message
  });
  
  throw lastError;
}

/**
 * Get a client from the pool with retry logic
 */
async function getClient(options = {}) {
  const maxRetries = options.maxRetries || MAX_RETRIES;
  let lastError;
  
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      const client = await pool.connect();
      
      // Add query timeout to client
      client.on('error', (err) => {
        logger.error('Pooled client error', { error: err.message });
      });
      
      return client;
    } catch (error) {
      lastError = error;
      
      if (attempt < maxRetries) {
        const delay = RETRY_DELAY_BASE * Math.pow(2, attempt - 1);
        logger.warn(`Failed to get client, retrying in ${delay}ms`, {
          attempt,
          maxRetries,
          error: error.message
        });
        
        await new Promise(resolve => setTimeout(resolve, delay));
      }
    }
  }
  
  throw lastError;
}

/**
 * Execute a transaction
 */
async function transaction(callback) {
  const client = await getClient();
  
  try {
    await client.query('BEGIN');
    const result = await callback(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

/**
 * Check database health
 */
async function healthCheck() {
  try {
    const start = Date.now();
    const result = await pool.query('SELECT 1 as health_check');
    const duration = Date.now() - start;
    
    // Get pool stats
    const poolStats = {
      total: pool.totalCount,
      idle: pool.idleCount,
      waiting: pool.waitingCount
    };
    
    isHealthy = true;
    lastHealthCheck = new Date().toISOString();
    connectionRetries = 0;
    
    return {
      status: 'healthy',
      latency: `${duration}ms`,
      timestamp: lastHealthCheck,
      pool: poolStats,
      database: result.rows[0].health_check === 1 ? 'connected' : 'error'
    };
  } catch (error) {
    isHealthy = false;
    lastHealthCheck = new Date().toISOString();
    
    logger.error('Database health check failed', { error: error.message });
    
    return {
      status: 'unhealthy',
      error: error.message,
      timestamp: lastHealthCheck,
      pool: {
        total: pool.totalCount,
        idle: pool.idleCount,
        waiting: pool.waitingCount
      }
    };
  }
}

/**
 * Initialize database connection with retry logic
 */
async function initialize(maxRetries = MAX_RETRIES) {
  logger.info('Initializing database connection...', {
    host: config.db.host || 'via connection string',
    database: config.db.database || 'via connection string'
  });
  
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      // Test connection
      const result = await pool.query('SELECT NOW() as current_time');
      
      logger.info('Database connection successful', {
        attempt,
        time: result.rows[0].current_time
      });
      
      isHealthy = true;
      connectionRetries = 0;
      
      return true;
    } catch (error) {
      connectionRetries = attempt;
      logger.error('Database connection failed', {
        attempt,
        maxRetries,
        error: error.message
      });
      
      if (attempt < maxRetries) {
        const delay = RETRY_DELAY_BASE * Math.pow(2, attempt - 1);
        logger.info(`Retrying in ${delay}ms...`);
        await new Promise(resolve => setTimeout(resolve, delay));
      }
    }
  }
  
  logger.error('Failed to connect to database after all retries');
  return false;
}

// Pool event handlers
pool.on('connect', (client) => {
  logger.debug('New client connected to pool');
});

pool.on('error', (err) => {
  logger.error('Unexpected error on idle database client', {
    error: err.message,
    code: err.code
  });
});

pool.on('remove', (client) => {
  logger.debug('Client removed from pool');
});

/**
 * Get database statistics
 */
function getStats() {
  return {
    total: pool.totalCount,
    idle: pool.idleCount,
    waiting: pool.waitingCount,
    max: poolConfig.max,
    min: poolConfig.min,
    healthy: isHealthy,
    lastHealthCheck
  };
}

/**
 * Close all database connections gracefully
 */
async function close() {
  logger.info('Closing database connections...');
  
  try {
    await pool.end();
    logger.info('All database connections closed');
    isHealthy = false;
  } catch (error) {
    logger.error('Error closing database connections', { error: error.message });
    throw error;
  }
}

// Health check interval (every 30 seconds in production)
if (process.env.NODE_ENV === 'production') {
  setInterval(async () => {
    const health = await healthCheck();
    if (health.status !== 'healthy') {
      logger.error('Database health check failed', health);
    }
  }, 30000);
}

module.exports = {
  pool,
  query,
  getClient,
  transaction,
  healthCheck,
  initialize,
  getStats,
  close,
  // Expose config for reference
  config: poolConfig
};
