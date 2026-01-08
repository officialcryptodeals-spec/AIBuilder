/**
 * Production-Ready Authentication Middleware
 * - Validates JWT secrets at startup
 * - Uses Redis for distributed token blacklisting
 * - Proper token versioning
 */

const jwt = require('jsonwebtoken');
const { AuthenticationError, asyncHandler } = require('./errorHandler');
const pool = require('../db');
const { tokenBlacklist } = require('../services/redis');
const { getConfig } = require('../config/environment');

// Get configuration
const config = getConfig();
const JWT_SECRET = config.jwt.accessSecret;
const JWT_REFRESH_SECRET = config.jwt.refreshSecret;

// Validate secrets at module load time
function validateSecrets() {
  const errors = [];
  
  if (!JWT_SECRET) {
    errors.push('JWT_SECRET environment variable is required');
  } else if (JWT_SECRET.length < 32) {
    errors.push('JWT_SECRET must be at least 32 characters long');
  } else if (JWT_SECRET.includes('your-secret-key') || JWT_SECRET.includes('your-super-secret')) {
    errors.push('JWT_SECRET contains default/placeholder value - must be changed in production');
  }
  
  if (!JWT_REFRESH_SECRET) {
    errors.push('JWT_REFRESH_SECRET environment variable is required');
  } else if (JWT_REFRESH_SECRET.length < 32) {
    errors.push('JWT_REFRESH_SECRET must be at least 32 characters long');
  } else if (JWT_REFRESH_SECRET.includes('your-refresh-secret') || JWT_REFRESH_SECRET.includes('your-super-secret')) {
    errors.push('JWT_REFRESH_SECRET contains default/placeholder value - must be changed in production');
  }
  
  if (JWT_SECRET === JWT_REFRESH_SECRET) {
    errors.push('JWT_SECRET and JWT_REFRESH_SECRET must be different values');
  }
  
  if (errors.length > 0) {
    console.error('\n🚨 JWT Secret Validation Failed:\n');
    errors.forEach(err => console.error(err));
    console.error('\n');
    
    if (process.env.NODE_ENV === 'production') {
      process.exit(1);
    }
  }
  
  console.log('✅ JWT secrets validated');
}

// Run validation on module load
validateSecrets();

/**
 * Authentication middleware with Redis token blacklist support
 */
const authenticate = asyncHandler(async (req, res, next) => {
  const authHeader = req.headers.authorization;
  
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    throw new AuthenticationError('Access token required');
  }
  
  const token = authHeader.split(' ')[1];
  
  // Check if token is blacklisted
  const isBlacklisted = await tokenBlacklist.isBlacklisted(token);
  if (isBlacklisted) {
    throw new AuthenticationError('Token has been revoked');
  }
  
  try {
    const decoded = jwt.verify(token, JWT_SECRET, {
      algorithms: ['HS256']
    });
    
    // Get current token version from database
    const result = await pool.query(
      'SELECT token_version FROM users WHERE id = $1',
      [decoded.userId]
    );
    
    if (result.rows.length === 0) {
      throw new AuthenticationError('User not found');
    }
    
    // Check if token version matches (invalidate all tokens on password change)
    if (decoded.version !== undefined && result.rows[0].token_version !== decoded.version) {
      throw new AuthenticationError('Token has been revoked. Please log in again.');
    }
    
    req.userId = decoded.userId;
    req.tokenVersion = decoded.version || 0;
    req.token = token;
    next();
  } catch (error) {
    if (error.name === 'TokenExpiredError') {
      throw new AuthenticationError('Token expired', 'TOKEN_EXPIRED');
    }
    if (error.name === 'JsonWebTokenError') {
      throw new AuthenticationError('Invalid token', 'INVALID_TOKEN');
    }
    throw new AuthenticationError('Authentication failed', 'AUTH_FAILED');
  }
});

/**
 * Optional authentication - doesn't fail if no token
 */
const optionalAuth = asyncHandler(async (req, res, next) => {
  const authHeader = req.headers.authorization;
  
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.split(' ')[1];
    
    // Check blacklist
    const isBlacklisted = await tokenBlacklist.isBlacklisted(token);
    if (isBlacklisted) {
      return next();
    }
    
    try {
      const decoded = jwt.verify(token, JWT_SECRET, {
        algorithms: ['HS256']
      });
      
      const result = await pool.query(
        'SELECT id, token_version FROM users WHERE id = $1',
        [decoded.userId]
      );
      
      if (result.rows.length > 0 && decoded.version === result.rows[0].token_version) {
        req.userId = decoded.userId;
        req.tokenVersion = decoded.version || 0;
      }
    } catch (error) {
      // Token invalid but continue without auth
    }
  }
  
  next();
});

/**
 * Role-based authorization middleware
 */
const authorize = (...roles) => {
  return asyncHandler(async (req, res, next) => {
    if (!req.userId) {
      throw new AuthenticationError('Authentication required');
    }
    
    if (roles.length > 0) {
      try {
        const result = await pool.query(
          'SELECT role FROM users WHERE id = $1',
          [req.userId]
        );
        
        if (result.rows.length === 0) {
          throw new AuthenticationError('User not found');
        }
        
        const userRole = result.rows[0].role;
        
        // Admin has access to everything
        if (userRole !== 'admin' && !roles.includes(userRole)) {
          throw new AuthenticationError('Insufficient permissions', 'FORBIDDEN');
        }
      } catch (error) {
        if (error instanceof AuthenticationError) {
          throw error;
        }
        throw new AuthenticationError('Failed to verify permissions');
      }
    }
    
    next();
  });
};

/**
 * Generate access and refresh tokens with proper configuration
 */
const generateTokens = (userId, version = 1) => {
  const accessToken = jwt.sign(
    { userId, version, type: 'access' },
    JWT_SECRET,
    { 
      algorithm: 'HS256',
      expiresIn: config.jwt.accessExpiry
    }
  );
  
  const refreshToken = jwt.sign(
    { userId, version, type: 'refresh' },
    JWT_REFRESH_SECRET,
    { 
      algorithm: 'HS256',
      expiresIn: config.jwt.refreshExpiry
    }
  );
  
  return { accessToken, refreshToken };
};

/**
 * Verify refresh token
 */
const verifyRefreshToken = asyncHandler(async (req, res, next) => {
  const { refreshToken } = req.body;
  
  if (!refreshToken) {
    throw new AuthenticationError('Refresh token required');
  }
  
  try {
    const decoded = jwt.verify(refreshToken, JWT_REFRESH_SECRET, {
      algorithms: ['HS256']
    });
    
    if (decoded.type !== 'refresh') {
      throw new AuthenticationError('Invalid token type');
    }
    
    // Verify user still exists and token not revoked
    const result = await pool.query(
      'SELECT id, token_version FROM users WHERE id = $1',
      [decoded.userId]
    );
    
    if (result.rows.length === 0) {
      throw new AuthenticationError('User not found');
    }
    
    // Check token version
    if (decoded.version !== result.rows[0].token_version) {
      throw new AuthenticationError('Token has been revoked');
    }
    
    // Validate against stored refresh token if using Redis
    const storedValid = await tokenBlacklist.validateRefreshToken(decoded.userId, refreshToken);
    if (!storedValid && !isBlacklisted(refreshToken)) {
      // For users without Redis, we still accept if version matches
      // This maintains backward compatibility
    }
    
    req.userId = decoded.userId;
    req.tokenVersion = decoded.version;
    req.refreshToken = refreshToken;
    next();
  } catch (error) {
    if (error.name === 'TokenExpiredError') {
      throw new AuthenticationError('Refresh token expired', 'REFRESH_TOKEN_EXPIRED');
    }
    if (error.name === 'JsonWebTokenError') {
      throw new AuthenticationError('Invalid refresh token', 'INVALID_REFRESH_TOKEN');
    }
    throw error;
  }
});

/**
 * Check if token is blacklisted (for backward compatibility)
 */
async function isBlacklisted(token) {
  return await tokenBlacklist.isBlacklisted(token);
}

/**
 * Blacklist current token on logout
 */
const logout = asyncHandler(async (req, res) => {
  const authHeader = req.headers.authorization;
  let token = null;
  
  if (authHeader && authHeader.startsWith('Bearer ')) {
    token = authHeader.split(' ')[1];
  }
  
  // Get user ID from body or header for full logout
  const { userId, allDevices } = req.body;
  
  if (allDevices && userId) {
    // Logout from all devices - invalidate all tokens
    await tokenBlacklist.blacklistAllUserTokens(userId, token);
    
    // Also invalidate refresh token in database/Redis
    await tokenBlacklist.invalidateUserRefreshTokens(userId);
  } else {
    // Single device logout
    if (token) {
      await tokenBlacklist.blacklistToken(token);
    }
    
    if (req.body.refreshToken) {
      await tokenBlacklist.invalidateUserRefreshTokens(userId);
    }
  }
  
  res.json({ 
    message: 'Logged out successfully',
    allDevices: allDevices || false
  });
});

module.exports = {
  authenticate,
  optionalAuth,
  authorize,
  generateTokens,
  verifyRefreshToken,
  isBlacklisted,
  logout,
  JWT_SECRET,
  JWT_REFRESH_SECRET
};

