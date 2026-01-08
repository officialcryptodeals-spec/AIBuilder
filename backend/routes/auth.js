const express = require('express');
const bcrypt = require('bcryptjs');
const pool = require('../db');
const { logger } = require('../middleware/logger');
const { asyncHandler, ValidationError, AuthenticationError, ConflictError, NotFoundError } = require('../middleware/errorHandler');
const { generateTokens, verifyRefreshToken, authenticate, logout } = require('../middleware/auth');
const { tokenBlacklist } = require('../services/redis');
const { validate, rules } = require('../middleware/validation');

const router = express.Router();

// Constants
const MAX_LOGIN_ATTEMPTS = 5;
const LOCKOUT_DURATION = 15 * 60 * 1000; // 15 minutes

// Password strength validator
const validatePasswordStrength = (password) => {
  const requirements = {
    minLength: password.length >= 8,
    hasUppercase: /[A-Z]/.test(password),
    hasLowercase: /[a-z]/.test(password),
    hasNumber: /\d/.test(password),
    hasSpecial: /[!@#$%^&*(),.?":{}|<>]/.test(password)
  };
  
  const failed = Object.entries(requirements)
    .filter(([_, passed]) => !passed)
    .map(([req]) => req);
  
  return {
    isValid: failed.length === 0,
    requirements,
    failed
  };
};

// User signup
router.post('/signup', validate('signup'), asyncHandler(async (req, res) => {
  const { email, name, password } = req.body;
  
  // Check password strength
  const passwordCheck = validatePasswordStrength(password);
  if (!passwordCheck.isValid) {
    throw new ValidationError('Password does not meet requirements', {
      requirements: passwordCheck.requirements
    });
  }

  // Check if user exists
  const existingUser = await pool.query(
    'SELECT id, email FROM users WHERE email = $1',
    [email.toLowerCase()]
  );

  if (existingUser.rows.length > 0) {
    throw new ConflictError('User with this email already exists');
  }

  // Hash password
  const hashedPassword = await bcrypt.hash(password, 12);

  // Create user
  const result = await pool.query(
    `INSERT INTO users (email, name, password_hash, token_version, created_at, updated_at) 
     VALUES ($1, $2, $3, 1, NOW(), NOW()) 
     RETURNING id, email, name, plan, created_at`,
    [email.toLowerCase(), name.trim(), hashedPassword]
  );

  const user = result.rows[0];
  const { accessToken, refreshToken } = generateTokens(user.id, 1);

  logger.info('New user registered', { userId: user.id, email: user.email });

  res.status(201).json({
    user: {
      id: user.id,
      email: user.email,
      name: user.name,
      plan: user.plan
    },
    accessToken,
    refreshToken,
    message: 'Account created successfully'
  });
}));

// User signin
router.post('/signin', rules.signin, asyncHandler(async (req, res) => {
  const { email, password } = req.body;

  // Find user with login attempt tracking
  const result = await pool.query(
    `SELECT id, email, name, password_hash, failed_attempts, lockout_until, plan, token_version
     FROM users WHERE email = $1`,
    [email.toLowerCase()]
  );

  if (result.rows.length === 0) {
    logger.warn('Failed login - user not found', { email: email.toLowerCase() });
    throw new AuthenticationError('Invalid email or password');
  }

  const user = result.rows[0];

  // Check if account is locked
  if (user.lockout_until && new Date(user.lockout_until) > new Date()) {
    const remainingTime = Math.ceil((new Date(user.lockout_until) - new Date()) / 60000);
    throw new AuthenticationError(`Account locked. Try again in ${remainingTime} minutes`);
  }

  // Verify password
  const passwordMatch = await bcrypt.compare(password, user.password_hash);
  
  if (!passwordMatch) {
    // Increment failed attempts
    const newAttempts = (user.failed_attempts || 0) + 1;
    let lockoutUntil = null;
    
    if (newAttempts >= MAX_LOGIN_ATTEMPTS) {
      lockoutUntil = new Date(Date.now() + LOCKOUT_DURATION);
      logger.warn('Account locked due to failed attempts', { 
        userId: user.id, 
        attempts: newAttempts 
      });
    }

    await pool.query(
      `UPDATE users SET failed_attempts = $1, lockout_until = $2, updated_at = NOW()
       WHERE id = $3`,
      [newAttempts, lockoutUntil, user.id]
    );

    throw new AuthenticationError('Invalid email or password');
  }

  // Reset failed attempts on successful login
  await pool.query(
    'UPDATE users SET failed_attempts = 0, lockout_until = NULL, updated_at = NOW() WHERE id = $1',
    [user.id]
  );

  const { accessToken, refreshToken } = generateTokens(user.id, user.token_version || 1);

  logger.info('User logged in', { userId: user.id, email: user.email });

  res.json({
    user: {
      id: user.id,
      email: user.email,
      name: user.name,
      plan: user.plan
    },
    accessToken,
    refreshToken,
    expiresIn: 900 // 15 minutes in seconds
  });
}));

// Refresh token
router.post('/refresh', verifyRefreshToken, asyncHandler(async (req, res) => {
  const userId = req.userId;
  const refreshToken = req.refreshToken;
  
  // Get current token version
  const result = await pool.query(
    'SELECT token_version FROM users WHERE id = $1',
    [userId]
  );
  
  if (result.rows.length === 0) {
    throw new NotFoundError('User');
  }
  
  // Invalidate old refresh token and generate new ones
  const { accessToken, refreshToken: newRefreshToken } = generateTokens(
    userId, 
    result.rows[0].token_version
  );
  
  // Store new refresh token
  await tokenBlacklist.storeRefreshToken(userId, newRefreshToken);
  
  res.json({
    accessToken,
    refreshToken: newRefreshToken,
    expiresIn: 900
  });
}));

// Logout with Redis-based token blacklisting
router.post('/logout', authenticate, asyncHandler(async (req, res) => {
  const { allDevices } = req.body;
  const userId = req.userId;
  
  // Blacklist current access token
  if (req.token) {
    await tokenBlacklist.blacklistToken(req.token);
  }
  
  // Invalidate refresh token
  await tokenBlacklist.invalidateUserRefreshTokens(userId);
  
  // If allDevices flag is set, invalidate all tokens for user
  if (allDevices) {
    await tokenBlacklist.blacklistAllUserTokens(userId, req.token);
  }
  
  logger.info('User logged out', { userId, allDevices: allDevices || false });
  
  res.json({ 
    message: 'Logged out successfully',
    allDevices: allDevices || false
  });
}));

// Logout from all devices (convenience endpoint)
router.post('/logout-all', authenticate, asyncHandler(async (req, res) => {
  const userId = req.userId;
  
  // Blacklist all tokens
  await tokenBlacklist.blacklistAllUserTokens(userId, req.token);
  
  logger.info('User logged out from all devices', { userId });
  
  res.json({ message: 'Logged out from all devices successfully' });
}));

// Get current user
router.get('/me', asyncHandler(async (req, res) => {
  if (!req.userId) {
    throw new AuthenticationError('Not authenticated');
  }

  const result = await pool.query(
    `SELECT id, email, name, avatar_url, plan, created_at, updated_at 
     FROM users WHERE id = $1`,
    [req.userId]
  );

  if (result.rows.length === 0) {
    throw new NotFoundError('User');
  }

  res.json(result.rows[0]);
}));

// Update profile
router.put('/profile', asyncHandler(async (req, res) => {
  if (!req.userId) {
    throw new AuthenticationError('Authentication required');
  }

  const { name, avatarUrl } = req.body;
  
  const result = await pool.query(
    `UPDATE users SET name = COALESCE($1, name), avatar_url = COALESCE($2, avatar_url), updated_at = NOW()
     WHERE id = $3 RETURNING id, email, name, avatar_url, plan`,
    [name, avatarUrl, req.userId]
  );

  if (result.rows.length === 0) {
    throw new NotFoundError('User');
  }

  logger.info('Profile updated', { userId: req.userId });

  res.json({
    user: result.rows[0],
    message: 'Profile updated successfully'
  });
}));

// Change password
router.put('/password', asyncHandler(async (req, res) => {
  if (!req.userId) {
    throw new AuthenticationError('Authentication required');
  }

  const { currentPassword, newPassword } = req.body;

  if (!currentPassword || !newPassword) {
    throw new ValidationError('Current password and new password are required');
  }

  // Validate new password strength
  const passwordCheck = validatePasswordStrength(newPassword);
  if (!passwordCheck.isValid) {
    throw new ValidationError('New password does not meet requirements', {
      requirements: passwordCheck.requirements
    });
  }

  // Get user with password
  const result = await pool.query(
    'SELECT password_hash, token_version FROM users WHERE id = $1',
    [req.userId]
  );

  if (result.rows.length === 0) {
    throw new NotFoundError('User');
  }

  const user = result.rows[0];

  // Verify current password
  const passwordMatch = await bcrypt.compare(currentPassword, user.password_hash);
  if (!passwordMatch) {
    throw new AuthenticationError('Current password is incorrect');
  }

  // Hash new password
  const hashedPassword = await bcrypt.hash(newPassword, 12);

  // Increment token version to invalidate existing tokens
  const newTokenVersion = (user.token_version || 0) + 1;

  await pool.query(
    `UPDATE users SET password_hash = $1, token_version = $2, updated_at = NOW() 
     WHERE id = $3`,
    [hashedPassword, newTokenVersion, req.userId]
  );

  logger.info('Password changed', { userId: req.userId });

  res.json({ message: 'Password changed successfully. Please log in again.' });
}));

module.exports = router;
