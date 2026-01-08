/**
 * Redis Client Configuration
 * Provides Redis connection for caching, session storage, and token blacklisting
 * Falls back to in-memory storage if Redis is not available
 */

const Redis = require('ioredis');
const { logger } = require('../middleware/logger');

// Redis client instance
let redisClient = null;
let useInMemoryFallback = false;

// In-memory fallback for token blacklisting (for single-instance deployments)
class InMemoryStore {
  constructor() {
    this.store = new Map();
    this.ttl = 7 * 24 * 60 * 60 * 1000; // 7 days default TTL
    
    // Cleanup interval
    setInterval(() => {
      const now = Date.now();
      for (const [key, { expiresAt, value }] of this.store.entries()) {
        if (now > expiresAt) {
          this.store.delete(key);
        }
      }
    }, 60 * 60 * 1000); // Cleanup every hour
  }

  async set(key, value, ttlMs = null) {
    const expiresAt = Date.now() + (ttlMs || this.ttl);
    this.store.set(key, { value, expiresAt });
    return 'OK';
  }

  async get(key) {
    const item = this.store.get(key);
    if (!item) return null;
    if (Date.now() > item.expiresAt) {
      this.store.delete(key);
      return null;
    }
    return item.value;
  }

  async delete(key) {
    return this.store.delete(key) ? 1 : 0;
  }

  async addToSet(setKey, value) {
    if (!this.store.has(setKey)) {
      this.store.set(setKey, { set: new Set(), expiresAt: Date.now() + this.ttl });
    }
    this.store.get(setKey).set.add(value);
    return 1;
  }

  async isInSet(setKey, value) {
    const item = this.store.get(setKey);
    if (!item || !item.set) return false;
    if (Date.now() > item.expiresAt) {
      this.store.delete(setKey);
      return false;
    }
    return item.set.has(value);
  }

  async removeFromSet(setKey, value) {
    const item = this.store.get(setKey);
    if (!item || !item.set) return 0;
    return item.set.delete(value) ? 1 : 0;
  }

  async close() {
    this.store.clear();
  }
}

const inMemoryStore = new InMemoryStore();

/**
 * Initialize Redis connection
 */
async function initRedis() {
  const redisUrl = process.env.REDIS_URL;
  
  if (!redisUrl) {
    logger.warn('REDIS_URL not set. Using in-memory storage (not recommended for production)');
    useInMemoryFallback = true;
    return null;
  }

  try {
    redisClient = new Redis(redisUrl, {
      maxRetriesPerRequest: 3,
      retryDelayOnFailover: 100,
      enableReadyCheck: true,
      lazyConnect: true,
      connectTimeout: 10000,
      commandTimeout: 5000
    });

    // Event handlers
    redisClient.on('connect', () => {
      logger.info('Redis connected successfully');
    });

    redisClient.on('error', (err) => {
      logger.error('Redis connection error', { error: err.message });
    });

    redisClient.on('close', () => {
      logger.warn('Redis connection closed');
    });

    redisClient.on('reconnecting', () => {
      logger.info('Redis reconnecting...');
    });

    // Test connection
    await redisClient.ping();
    logger.info('Redis ping successful');
    
    return redisClient;
  } catch (error) {
    logger.error('Failed to connect to Redis', { error: error.message });
    logger.warn('Falling back to in-memory storage');
    useInMemoryFallback = true;
    return null;
  }
}

/**
 * Get Redis client (or in-memory fallback)
 */
function getClient() {
  return useInMemoryFallback ? inMemoryStore : redisClient;
}

/**
 * Check if Redis is available
 */
function isRedisAvailable() {
  return !useInMemoryFallback && redisClient !== null;
}

/**
 * Close Redis connection gracefully
 */
async function closeRedis() {
  if (redisClient) {
    try {
      await redisClient.quit();
      logger.info('Redis connection closed gracefully');
    } catch (error) {
      logger.error('Error closing Redis connection', { error: error.message });
    }
    redisClient = null;
  }
  if (inMemoryStore) {
    await inMemoryStore.close();
  }
}

/**
 * Token Blacklisting Service
 * Uses Redis for distributed token blacklist across multiple instances
 */
class TokenBlacklistService {
  constructor() {
    this.blacklistPrefix = 'token:blacklist:';
    this.refreshTokenPrefix = 'token:refresh:';
    this.userSessionPrefix = 'session:user:';
  }

  /**
   * Add token to blacklist
   */
  async blacklistToken(token, expiresInMs = null) {
    const client = getClient();
    const key = this.blacklistPrefix + token;
    
    if (expiresInMs) {
      await client.set(key, '1', expiresInMs);
    } else {
      // Default: expire when JWT would naturally expire
      await client.set(key, '1', 7 * 24 * 60 * 60 * 1000); // 7 days
    }
    
    return true;
  }

  /**
   * Check if token is blacklisted
   */
  async isBlacklisted(token) {
    const client = getClient();
    const key = this.blacklistPrefix + token;
    const result = await client.get(key);
    return result === '1';
  }

  /**
   * Remove token from blacklist
   */
  async unblacklistToken(token) {
    const client = getClient();
    const key = this.blacklistPrefix + token;
    await client.delete(key);
    return true;
  }

  /**
   * Store refresh token for user
   */
  async storeRefreshToken(userId, refreshToken, expiresInMs = 7 * 24 * 60 * 60 * 1000) {
    const client = getClient();
    const key = this.refreshTokenPrefix + userId;
    await client.set(key, refreshToken, expiresInMs);
  }

  /**
   * Get stored refresh token for user
   */
  async getRefreshToken(userId) {
    const client = getClient();
    const key = this.refreshTokenPrefix + userId;
    return await client.get(key);
  }

  /**
   * Invalidate all refresh tokens for user (on password change)
   */
  async invalidateUserRefreshTokens(userId) {
    const client = getClient();
    const key = this.refreshTokenPrefix + userId;
    await client.delete(key);
  }

  /**
   * Check if refresh token matches stored one
   */
  async validateRefreshToken(userId, refreshToken) {
    const stored = await this.getRefreshToken(userId);
    return stored === refreshToken;
  }

  /**
   * Set user session
   */
  async setUserSession(userId, sessionData, ttlMs = 24 * 60 * 60 * 1000) {
    const client = getClient();
    const key = this.userSessionPrefix + userId;
    await client.set(key, JSON.stringify(sessionData), ttlMs);
  }

  /**
   * Get user session
   */
  async getUserSession(userId) {
    const client = getClient();
    const key = this.userSessionPrefix + userId;
    const data = await client.get(key);
    return data ? JSON.parse(data) : null;
  }

  /**
   * Delete user session
   */
  async deleteUserSession(userId) {
    const client = getClient();
    const key = this.userSessionPrefix + userId;
    await client.delete(key);
  }

  /**
   * Blacklist all tokens for a user (logout all devices)
   */
  async blacklistAllUserTokens(userId, accessToken) {
    // Store a version marker that invalidates all tokens
    const client = getClient();
    const versionKey = 'user:tokenversion:' + userId;
    await client.incr(versionKey);
    
    // Blacklist current access token
    if (accessToken) {
      await this.blacklistToken(accessToken);
    }
  }
}

// Export singleton instance
const tokenBlacklist = new TokenBlacklistService();

module.exports = {
  initRedis,
  getClient,
  isRedisAvailable,
  closeRedis,
  tokenBlacklist,
  InMemoryStore
};

