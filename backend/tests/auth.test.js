/**
 * Unit Tests - Authentication Middleware
 */

const jwt = require('jsonwebtoken');

// Mock dependencies
jest.mock('../services/redis', () => ({
  tokenBlacklist: {
    isBlacklisted: jest.fn(),
    blacklistToken: jest.fn(),
    invalidateUserRefreshTokens: jest.fn()
  }
}));

jest.mock('../db', () => ({
  query: jest.fn()
}));

jest.mock('../config/environment', () => ({
  getConfig: () => ({
    jwt: {
      accessSecret: 'test-access-secret-32-characters-long',
      refreshSecret: 'test-refresh-secret-32-characters-long',
      accessExpiry: '15m',
      refreshExpiry: '7d'
    },
    server: {
      port: 3001,
      requestTimeout: 30000
    }
  })
}));

const { authenticate, optionalAuth, authorize, generateTokens, verifyRefreshToken } = require('../middleware/auth');
const pool = require('../db');
const { tokenBlacklist } = require('../services/redis');

describe('Authentication Middleware', () => {
  let mockReq;
  let mockRes;
  let mockNext;

  beforeEach(() => {
    mockReq = {
      headers: {},
      body: {}
    };
    mockRes = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn()
    };
    mockNext = jest.fn();
    jest.clearAllMocks();
  });

  describe('generateTokens', () => {
    it('should generate access and refresh tokens', () => {
      const tokens = generateTokens(1, 1);
      
      expect(tokens).toHaveProperty('accessToken');
      expect(tokens).toHaveProperty('refreshToken');
      expect(typeof tokens.accessToken).toBe('string');
      expect(typeof tokens.refreshToken).toBe('string');
    });

    it('should generate tokens with correct payload', () => {
      const tokens = generateTokens(123, 2);
      
      const decoded = jwt.verify(tokens.accessToken, 'test-access-secret-32-characters-long');
      expect(decoded.userId).toBe(123);
      expect(decoded.version).toBe(2);
      expect(decoded.type).toBe('access');
    });
  });

  describe('authenticate', () => {
    it('should throw error if no authorization header', async () => {
      await authenticate(mockReq, mockRes, mockNext);
      
      expect(mockNext).toHaveBeenCalled();
      expect(mockNext.mock.calls[0][0]).toMatchObject({
        message: 'Access token required',
        statusCode: 401
      });
    });

    it('should throw error if token is blacklisted', async () => {
      tokenBlacklist.isBlacklisted.mockResolvedValue(true);
      mockReq.headers.authorization = 'Bearer valid-token';
      
      await authenticate(mockReq, mockRes, mockNext);
      
      expect(mockNext).toHaveBeenCalled();
      expect(mockNext.mock.calls[0][0]).toMatchObject({
        message: 'Token has been revoked'
      });
    });

    it('should throw error if token is invalid', async () => {
      tokenBlacklist.isBlacklisted.mockResolvedValue(false);
      mockReq.headers.authorization = 'Bearer invalid-token';
      
      await authenticate(mockReq, mockRes, mockNext);
      
      expect(mockNext).toHaveBeenCalled();
      expect(mockNext.mock.calls[0][0]).toMatchObject({
        message: 'Invalid token'
      });
    });

    it('should authenticate valid token', async () => {
      const token = jwt.sign(
        { userId: 1, version: 1 },
        'test-access-secret-32-characters-long',
        { expiresIn: '15m' }
      );
      
      tokenBlacklist.isBlacklisted.mockResolvedValue(false);
      pool.query.mockResolvedValue({ rows: [{ token_version: 1 }] });
      mockReq.headers.authorization = `Bearer ${token}`;
      
      await authenticate(mockReq, mockRes, mockNext);
      
      expect(mockNext).toHaveBeenCalledWith();
      expect(mockReq.userId).toBe(1);
    });

    it('should reject expired token', async () => {
      const token = jwt.sign(
        { userId: 1, version: 1 },
        'test-access-secret-32-characters-long',
        { expiresIn: '-1s' }
      );
      
      tokenBlacklist.isBlacklisted.mockResolvedValue(false);
      mockReq.headers.authorization = `Bearer ${token}`;
      
      await authenticate(mockReq, mockRes, mockNext);
      
      expect(mockNext).toHaveBeenCalled();
      expect(mockNext.mock.calls[0][0]).toMatchObject({
        message: 'Token expired'
      });
    });

    it('should reject token with mismatched version', async () => {
      const token = jwt.sign(
        { userId: 1, version: 1 },
        'test-access-secret-32-characters-long',
        { expiresIn: '15m' }
      );
      
      tokenBlacklist.isBlacklisted.mockResolvedValue(false);
      pool.query.mockResolvedValue({ rows: [{ token_version: 2 }] });
      mockReq.headers.authorization = `Bearer ${token}`;
      
      await authenticate(mockReq, mockRes, mockNext);
      
      expect(mockNext).toHaveBeenCalled();
      expect(mockNext.mock.calls[0][0]).toMatchObject({
        message: 'Token has been revoked'
      });
    });
  });

  describe('optionalAuth', () => {
    it('should proceed without token', async () => {
      await optionalAuth(mockReq, mockRes, mockNext);
      
      expect(mockNext).toHaveBeenCalledWith();
      expect(mockReq.userId).toBeUndefined();
    });

    it('should authenticate valid token without requiring it', async () => {
      const token = jwt.sign(
        { userId: 1, version: 1 },
        'test-access-secret-32-characters-long',
        { expiresIn: '15m' }
      );
      
      tokenBlacklist.isBlacklisted.mockResolvedValue(false);
      pool.query.mockResolvedValue({ rows: [{ token_version: 1 }] });
      mockReq.headers.authorization = `Bearer ${token}`;
      
      await optionalAuth(mockReq, mockRes, mockNext);
      
      expect(mockNext).toHaveBeenCalledWith();
      expect(mockReq.userId).toBe(1);
    });

    it('should continue without auth for invalid token', async () => {
      mock = 'Bearer invalidReq.headers.authorization-token';
      
      await optionalAuth(mockReq, mockRes, mockNext);
      
      expect(mockNext).toHaveBeenCalledWith();
      expect(mockReq.userId).toBeUndefined();
    });
  });

  describe('authorize', () => {
    it('should throw error if no user', async () => {
      const authorizeMiddleware = authorize('admin');
      
      await authorizeMiddleware(mockReq, mockRes, mockNext);
      
      expect(mockNext).toHaveBeenCalled();
      expect(mockNext.mock.calls[0][0]).toMatchObject({
        message: 'Authentication required'
      });
    });

    it('should authorize user with correct role', async () => {
      mockReq.userId = 1;
      pool.query.mockResolvedValue({ rows: [{ role: 'admin' }] });
      
      const authorizeMiddleware = authorize('admin');
      await authorizeMiddleware(mockReq, mockRes, mockNext);
      
      expect(mockNext).toHaveBeenCalledWith();
    });

    it('should reject user with incorrect role', async () => {
      mockReq.userId = 1;
      pool.query.mockResolvedValue({ rows: [{ role: 'user' }] });
      
      const authorizeMiddleware = authorize('admin');
      await authorizeMiddleware(mockReq, mockRes, mockNext);
      
      expect(mockNext).toHaveBeenCalled();
      expect(mockNext.mock.calls[0][0]).toMatchObject({
        message: 'Insufficient permissions'
      });
    });
  });
});

