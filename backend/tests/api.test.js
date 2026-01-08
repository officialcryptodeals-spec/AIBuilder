/**
 * Integration Tests - API Endpoints
 * Tests the full API stack including database interactions
 */

const request = require('supertest');
const jwt = require('jsonwebtoken');

// Set test environment
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-secret-32-characters-long-for-testing';
process.env.JWT_REFRESH_SECRET = 'test-refresh-32-characters-long-for-testing';

// Mock database before requiring app
jest.mock('../db', () => ({
  query: jest.fn(),
  pool: {
    on: jest.fn(),
    connect: jest.fn()
  },
  initialize: jest.fn().mockResolvedValue(true),
  healthCheck: jest.fn().mockResolvedValue({
    status: 'healthy',
    timestamp: new Date().toISOString()
  })
}));

// Mock Redis
jest.mock('../services/redis', () => ({
  initRedis: jest.fn().mockResolvedValue(null),
  isRedisAvailable: jest.fn().mockReturnValue(false),
  closeRedis: jest.fn().mockResolvedValue(undefined),
  tokenBlacklist: {
    isBlacklisted: jest.fn().mockResolvedValue(false),
    blacklistToken: jest.fn().mockResolvedValue(true),
    invalidateUserRefreshTokens: jest.fn().mockResolvedValue(true),
    storeRefreshToken: jest.fn().mockResolvedValue(true),
    validateRefreshToken: jest.fn().mockResolvedValue(true),
    blacklistAllUserTokens: jest.fn().mockResolvedValue(true)
  }
}));

const { app } = require('../server');
const pool = require('../db');
const { tokenBlacklist } = require('../services/redis');

// Helper function to generate test tokens
function generateTestToken(userId = 1, version = 1, expiresIn = '1h') {
  return jwt.sign(
    { userId, version, type: 'access' },
    'test-secret-32-characters-long-for-testing',
    { expiresIn }
  );
}

describe('API Integration Tests', () => {
  let server;

  beforeAll(() => {
    server = app.listen(0); // Random port
  });

  afterAll(() => {
    server.close();
  });

  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('Health Endpoints', () => {
    it('GET /health should return health status', async () => {
      const res = await request(server).get('/health');
      
      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('status', 'ok');
      expect(res.body).toHaveProperty('timestamp');
      expect(res.body).toHaveProperty('version');
    });

    it('GET /live should return alive status', async () => {
      const res = await request(server).get('/live');
      
      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('status', 'alive');
    });

    it('GET /ready should check database connection', async () => {
      pool.query.mockResolvedValue({ rows: [{ '?column?': 1 }] });
      
      const res = await request(server).get('/ready');
      
      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('status', 'ready');
    });
  });

  describe('API Info', () => {
    it('GET /api should return API information', async () => {
      const res = await request(server).get('/api');
      
      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('name', 'AI Builder API');
      expect(res.body).toHaveProperty('version', '2.0.0');
      expect(res.body).toHaveProperty('endpoints');
    });
  });

  describe('Auth Endpoints', () => {
    describe('POST /api/auth/signup', () => {
      it('should reject invalid email', async () => {
        const res = await request(server)
          .post('/api/auth/signup')
          .send({
            email: 'invalid-email',
            name: 'Test User',
            password: 'Test@123'
          });
        
        expect(res.status).toBe(400);
        expect(res.body).toHaveProperty('error');
      });

      it('should reject weak password', async () => {
        const res = await request(server)
          .post('/api/auth/signup')
          .send({
            email: 'test@example.com',
            name: 'Test User',
            password: 'weak'
          });
        
        expect(res.status).toBe(400);
        expect(res.body.code).toBe('VALIDATION_ERROR');
      });

      it('should reject duplicate email', async () => {
        pool.query.mockResolvedValueOnce({ rows: [{ id: 1 }] }); // User exists
        
        const res = await request(server)
          .post('/api/auth/signup')
          .send({
            email: 'existing@example.com',
            name: 'Test User',
            password: 'Secure@123456'
          });
        
        expect(res.status).toBe(409);
        expect(res.body.code).toBe('CONFLICT');
      });
    });

    describe('POST /api/auth/signin', () => {
      it('should reject non-existent user', async () => {
        pool.query.mockResolvedValueOnce({ rows: [] });
        
        const res = await request(server)
          .post('/api/auth/signin')
          .send({
            email: 'nonexistent@example.com',
            password: 'password'
          });
        
        expect(res.status).toBe(401);
      });

      it('should reject locked account', async () => {
        pool.query.mockResolvedValueOnce({
          rows: [{
            id: 1,
            failed_attempts: 5,
            lockout_until: new Date(Date.now() + 15 * 60 * 1000).toISOString()
          }]
        });
        
        const res = await request(server)
          .post('/api/auth/signin')
          .send({
            email: 'locked@example.com',
            password: 'password'
          });
        
        expect(res.status).toBe(401);
        expect(res.body.message).toContain('locked');
      });
    });
  });

  describe('Code Analysis Endpoints', () => {
    const authToken = generateTestToken(1, 1);

    it('POST /api/code/analyze should require authentication', async () => {
      const res = await request(server)
        .post('/api/code/analyze')
        .send({ code: 'console.log("test");' });
      
      expect(res.status).toBe(401);
    });

    it('POST /api/code/analyze should analyze code', async () => {
      pool.query.mockResolvedValueOnce({ rows: [{ id: 1 }] }); // User exists
      
      const res = await request(server)
        .post('/api/code/analyze')
        .set('Authorization', `Bearer ${authToken}`)
        .send({
          code: 'console.log("test");',
          language: 'javascript'
        });
      
      expect(res.status).toBe(200);
      expect(res.body).toHaveProperty('issues');
      expect(res.body).toHaveProperty('summary');
    });

    it('should detect console.log issues', async () => {
      pool.query.mockResolvedValueOnce({ rows: [{ id: 1 }] });
      
      const res = await request(server)
        .post('/api/code/analyze')
        .set('Authorization', `Bearer ${authToken}`)
        .send({
          code: 'console.log("debug");',
          language: 'javascript'
        });
      
      expect(res.status).toBe(200);
      const consoleIssue = res.body.issues.find(i => i.rule === 'no-console');
      expect(consoleIssue).toBeDefined();
      expect(consoleIssue.severity).toBe('warning');
    });

    it('should detect hardcoded secrets', async () => {
      pool.query.mockResolvedValueOnce({ rows: [{ id: 1 }] });
      
      const res = await request(server)
        .post('/api/code/analyze')
        .set('Authorization', `Bearer ${authToken}`)
        .send({
          code: 'const apiKey = "sk-1234567890";',
          language: 'javascript'
        });
      
      expect(res.status).toBe(200);
      const secretIssue = res.body.issues.find(i => i.rule === 'hardcoded-secrets');
      expect(secretIssue).toBeDefined();
      expect(secretIssue.severity).toBe('critical');
    });

    it('should calculate code complexity', async () => {
      pool.query.mockResolvedValueOnce({ rows: [{ id: 1 }] });
      
      const res = await request(server)
        .post('/api/code/analyze')
        .set('Authorization', `Bearer ${authToken}`)
        .send({
          code: 'function test() { if (a) { if (b) { return 1; } } return 0; }',
          language: 'javascript'
        });
      
      expect(res.status).toBe(200);
      expect(res.body.complexity).toBeDefined();
      expect(res.body.complexity.cyclomaticComplexity).toBeGreaterThan(1);
    });
  });

  describe('Rate Limiting', () => {
    it('should include rate limit headers', async () => {
      const res = await request(server).get('/health');
      
      expect(res.headers['x-ratelimit-limit']).toBeDefined();
      expect(res.headers['x-ratelimit-remaining']).toBeDefined();
      expect(res.headers['x-ratelimit-reset']).toBeDefined();
    });
  });

  describe('Error Handling', () => {
    it('should return 404 for unknown routes', async () => {
      const res = await request(server).get('/unknown/route');
      
      expect(res.status).toBe(404);
      expect(res.body.code).toBe('NOT_FOUND');
    });
  });
});

describe('Security Tests', () => {
  let server;

  beforeAll(() => {
    server = app.listen(0);
  });

  afterAll(() => {
    server.close();
  });

  it('should include security headers', async () => {
    const res = await request(server).get('/health');
    
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-frame-options']).toBe('SAMEORIGIN');
    expect(res.headers['x-xss-protection']).toBe('1; mode=block');
    expect(res.headers['strict-transport-security']).toBeDefined();
  });

  it('should reject tokens with wrong signature', async () => {
    const wrongToken = jwt.sign(
      { userId: 1, version: 1 },
      'wrong-secret',
      { expiresIn: '1h' }
    );
    
    const res = await request(server)
      .post('/api/code/analyze')
      .set('Authorization', `Bearer ${wrongToken}`)
      .send({ code: 'test' });
    
    expect(res.status).toBe(401);
  });

  it('should reject expired tokens', async () => {
    const expiredToken = jwt.sign(
      { userId: 1, version: 1 },
      'test-secret-32-characters-long-for-testing',
      { expiresIn: '-1s' }
    );
    
    const res = await request(server)
      .post('/api/code/analyze')
      .set('Authorization', `Bearer ${expiredToken}`)
      .send({ code: 'test' });
    
    expect(res.status).toBe(401);
  });
});

