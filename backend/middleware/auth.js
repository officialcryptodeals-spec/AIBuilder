const jwt = require('jsonwebtoken');
const { AuthenticationError, asyncHandler } = require('./errorHandler');
const pool = require('../db');

const JWT_SECRET = process.env.JWT_SECRET || 'your-secret-key-change-in-production';
const JWT_REFRESH_SECRET = process.env.JWT_REFRESH_SECRET || 'your-refresh-secret-change-in-production';

// Authentication middleware
const authenticate = asyncHandler(async (req, res, next) => {
  const authHeader = req.headers.authorization;
  
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    throw new AuthenticationError('Access token required');
  }
  
  const token = authHeader.split(' ')[1];
  
  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    req.userId = decoded.userId;
    req.tokenVersion = decoded.version || 0;
    next();
  } catch (error) {
    if (error.name === 'TokenExpiredError') {
      throw new AuthenticationError('Token expired');
    }
    if (error.name === 'JsonWebTokenError') {
      throw new AuthenticationError('Invalid token');
    }
    throw new AuthenticationError('Authentication failed');
  }
});

// Optional authentication - doesn't fail if no token
const optionalAuth = asyncHandler(async (req, res, next) => {
  const authHeader = req.headers.authorization;
  
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.split(' ')[1];
    
    try {
      const decoded = jwt.verify(token, JWT_SECRET);
      req.userId = decoded.userId;
      req.tokenVersion = decoded.version || 0;
    } catch (error) {
      // Token invalid but continue without auth
    }
  }
  
  next();
});

// Check if user is the resource owner or admin
const authorize = (...roles) => {
  return asyncHandler(async (req, res, next) => {
    if (!req.userId) {
      throw new AuthenticationError('Authentication required');
    }
    
    if (roles.length > 0 && !roles.includes('admin')) {
      // For role-based authorization, fetch user from DB
      try {
        const result = await pool.query(
          'SELECT role FROM users WHERE id = $1',
          [req.userId]
        );
        
        if (result.rows.length === 0) {
          throw new AuthenticationError('User not found');
        }
        
        const userRole = result.rows[0].role;
        
        if (!roles.includes(userRole) && userRole !== 'admin') {
          throw new AuthorizationError('Insufficient permissions');
        }
      } catch (error) {
        if (error instanceof AuthenticationError || error instanceof AuthorizationError) {
          throw error;
        }
        throw new AuthenticationError('Failed to verify permissions');
      }
    }
    
    next();
  });
};

// Generate tokens
const generateTokens = (userId, version = 0) => {
  const accessToken = jwt.sign(
    { userId, version },
    JWT_SECRET,
    { expiresIn: '15m' }
  );
  
  const refreshToken = jwt.sign(
    { userId, version, type: 'refresh' },
    JWT_REFRESH_SECRET,
    { expiresIn: '7d' }
  );
  
  return { accessToken, refreshToken };
};

// Verify refresh token
const verifyRefreshToken = asyncHandler(async (req, res, next) => {
  const { refreshToken } = req.body;
  
  if (!refreshToken) {
    throw new AuthenticationError('Refresh token required');
  }
  
  try {
    const decoded = jwt.verify(refreshToken, JWT_REFRESH_SECRET);
    
    // Verify user still exists and token not revoked
    const result = await pool.query(
      'SELECT id, token_version FROM users WHERE id = $1',
      [decoded.userId]
    );
    
    if (result.rows.length === 0) {
      throw new AuthenticationError('User not found');
    }
    
    if (result.rows[0].token_version !== decoded.version) {
      throw new AuthenticationError('Token revoked');
    }
    
    req.userId = decoded.userId;
    req.tokenVersion = decoded.version;
    next();
  } catch (error) {
    if (error.name === 'TokenExpiredError') {
      throw new AuthenticationError('Refresh token expired');
    }
    if (error.name === 'JsonWebTokenError') {
      throw new AuthenticationError('Invalid refresh token');
    }
    throw error;
  }
});

// Token blacklist for logout
const tokenBlacklist = new Set();

// Middleware to check if token is blacklisted
const checkBlacklist = asyncHandler(async (req, res, next) => {
  const authHeader = req.headers.authorization;
  
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.split(' ')[1];
    
    if (tokenBlacklist.has(token)) {
      throw new AuthenticationError('Token has been revoked');
    }
  }
  
  next();
});

module.exports = {
  authenticate,
  optionalAuth,
  authorize,
  generateTokens,
  verifyRefreshToken,
  checkBlacklist,
  tokenBlacklist,
  JWT_SECRET,
  JWT_REFRESH_SECRET
};

