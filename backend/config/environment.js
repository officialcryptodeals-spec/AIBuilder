/**
 * Environment Configuration with Validation
 * Ensures all required environment variables are set in production
 */

require('dotenv').config();

const REQUIRED_ENV_VARS = {
  // JWT Secrets (Critical for security)
  JWT_SECRET: 'JWT access token secret (minimum 32 characters)',
  JWT_REFRESH_SECRET: 'JWT refresh token secret (minimum 32 characters)',
  
  // Server
  NODE_ENV: 'Environment (production/development)',
  PORT: 'Server port'
};

const OPTIONAL_ENV_VARS = {
  // Database (Supabase/PostgreSQL)
  DATABASE_URL: 'Full database connection string (e.g. postgres://...)',
  DB_USER: 'Database user (if not using DATABASE_URL)',
  DB_PASSWORD: 'Database password (if not using DATABASE_URL)',
  DB_HOST: 'Database host (if not using DATABASE_URL)',
  DB_PORT: 'Database port (if not using DATABASE_URL)',
  DB_NAME: 'Database name (if not using DATABASE_URL)',
  DB_SSL: 'Enable SSL for database connection (true/false)',

  // Redis (for scaling)
  REDIS_URL: 'Redis connection URL for caching and session storage',
  
  // CORS
  CORS_ORIGIN: 'Allowed CORS origins (comma-separated for multiple)',
  
  // Logging
  LOG_LEVEL: 'Log level (debug, info, warn, error)',
  
  // Rate Limiting
  RATE_LIMIT_WINDOW_MS: 'Rate limit window in milliseconds',
  RATE_LIMIT_MAX_REQUESTS: 'Max requests per window',
  
  // Timeout
  REQUEST_TIMEOUT_MS: 'Request timeout in milliseconds',
  
  // Metrics
  METRICS_ENABLED: 'Enable detailed metrics collection',
  
  // Security
  BCRYPT_ROUNDS: 'Number of bcrypt rounds for password hashing',
  JWT_ACCESS_EXPIRY: 'JWT access token expiry (e.g., 15m, 1h)',
  JWT_REFRESH_EXPIRY: 'JWT refresh token expiry (e.g., 7d, 30d)'
};

// Validate environment variables
function validateEnvironment() {
  const errors = [];
  const warnings = [];
  const nodeEnv = process.env.NODE_ENV || 'development';
  const isProduction = nodeEnv === 'production';
  
  // Check standard required variables
  for (const [varName, description] of Object.entries(REQUIRED_ENV_VARS)) {
    const value = process.env[varName];
    
    if (!value) {
      errors.push(`❌ ${varName}: ${description} is required`);
    } else if (varName.includes('SECRET') && value.length < 32) {
      errors.push(`❌ ${varName}: Must be at least 32 characters long`);
    }
  }

  // Check Database Configuration (Either DATABASE_URL or individual fields)
  if (!process.env.DATABASE_URL) {
    const requiredDbVars = ['DB_USER', 'DB_PASSWORD', 'DB_HOST', 'DB_PORT', 'DB_NAME'];
    const missingDbVars = requiredDbVars.filter(v => !process.env[v]);
    
    if (missingDbVars.length > 0) {
      errors.push(`❌ Database Configuration: Either DATABASE_URL or individual DB vars (${missingDbVars.join(', ')}) must be set`);
    }
  }
  
  // Production-specific validations
  if (isProduction) {
    // JWT secrets should not be default values
    if (process.env.JWT_SECRET?.includes('your-secret-key')) {
      errors.push('❌ JWT_SECRET: Default placeholder detected. Set a strong secret in production');
    }
    if (process.env.JWT_REFRESH_SECRET?.includes('your-refresh-secret')) {
      errors.push('❌ JWT_REFRESH_SECRET: Default placeholder detected. Set a strong secret in production');
    }
    
    // Warn about missing production-only variables
    if (!process.env.REDIS_URL) {
      warnings.push('⚠️  REDIS_URL: Not set. Token blacklisting will use in-memory storage (not scalable)');
    }
    if (!process.env.CORS_ORIGIN || process.env.CORS_ORIGIN === '*') {
      warnings.push('⚠️  CORS_ORIGIN: Wildcard (*) detected. Restrict to specific origins in production');
    }
  }
  
  // Validate JWT secrets are different
  if (process.env.JWT_SECRET === process.env.JWT_REFRESH_SECRET) {
    errors.push('❌ JWT_SECRET and JWT_REFRESH_SECRET must be different values');
  }
  
  return {
    isValid: errors.length === 0,
    isProduction,
    errors,
    warnings,
    config: getConfig()
  };
}

// Get configuration object
function getConfig() {
  const dbConfig = process.env.DATABASE_URL 
    ? { connectionString: process.env.DATABASE_URL }
    : {
        user: process.env.DB_USER,
        password: process.env.DB_PASSWORD,
        host: process.env.DB_HOST,
        port: parseInt(process.env.DB_PORT) || 5432,
        database: process.env.DB_NAME
      };

  // Auto-configure SSL for Supabase or if explicitly enabled
  const isSupabase = process.env.DATABASE_URL && process.env.DATABASE_URL.includes('supabase');
  dbConfig.ssl = (process.env.DB_SSL === 'true' || isSupabase) ? { rejectUnauthorized: false } : false;

  return {
    // Database
    db: dbConfig,
    
    // JWT
    jwt: {
      accessSecret: process.env.JWT_SECRET,
      refreshSecret: process.env.JWT_REFRESH_SECRET,
      accessExpiry: process.env.JWT_ACCESS_EXPIRY || '15m',
      refreshExpiry: process.env.JWT_REFRESH_EXPIRY || '7d',
      bcryptRounds: parseInt(process.env.BCRYPT_ROUNDS) || 12
    },
    
    // Server
    server: {
      port: parseInt(process.env.PORT) || 3001,
      nodeEnv: process.env.NODE_ENV || 'development',
      requestTimeout: parseInt(process.env.REQUEST_TIMEOUT_MS) || 30000
    },
    
    // Rate Limiting
    rateLimit: {
      windowMs: parseInt(process.env.RATE_LIMIT_WINDOW_MS) || 15 * 60 * 1000, // 15 minutes
      maxRequests: parseInt(process.env.RATE_LIMIT_MAX_REQUESTS) || 100
    },
    
    // Redis
    redis: {
      url: process.env.REDIS_URL || null
    },
    
    // CORS
    cors: {
      origin: process.env.CORS_ORIGIN?.split(',') || ['*'],
      credentials: true
    },
    
    // Logging
    logging: {
      level: process.env.LOG_LEVEL || 'info'
    },
    
    // Metrics
    metrics: {
      enabled: process.env.METRICS_ENABLED === 'true'
    }
  };
}

// Initialize environment and log results
function init() {
  const validation = validateEnvironment();
  
  if (validation.errors.length > 0) {
    console.error('\n🚨 Environment Validation Failed:\n');
    validation.errors.forEach(error => console.error(error));
    console.error('\n');
    
    if (validation.isProduction) {
      process.exit(1);
    }
  }
  
  if (validation.warnings.length > 0) {
    console.warn('\n⚠️  Environment Warnings:\n');
    validation.warnings.forEach(warning => console.warn(warning));
    console.warn('\n');
  }
  
  if (validation.isProduction) {
    console.log('✅ Production environment validated');
  }
  
  return validation;
}

// Export for use in other modules
module.exports = {
  validateEnvironment,
  getConfig,
  init,
  REQUIRED_ENV_VARS,
  OPTIONAL_ENV_VARS
};

// Run validation if executed directly
if (require.main === module) {
  const result = init();
  console.log('\n📋 Current Configuration:\n');
  console.log(JSON.stringify(result.config, null, 2));
}
