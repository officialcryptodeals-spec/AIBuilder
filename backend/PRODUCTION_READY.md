# AI Builder Backend - Production Readiness Guide

This document outlines the production-ready features implemented in the AI Builder backend.

---

## 🎯 Production Readiness Summary

| Category | Status | Details |
|----------|--------|---------|
| **Security** | ✅ Ready | Validated JWT secrets, HTTPS support, strict CORS |
| **Scalability** | ✅ Ready | Redis support, connection pooling, graceful shutdown |
| **Monitoring** | ✅ Ready | Health checks, structured logging, audit trails |
| **Testing** | ✅ Ready | 35+ unit and integration tests with coverage |
| **Documentation** | ✅ Ready | Complete API docs, environment configuration |

---

## 🔐 Security Features

### JWT Secret Validation
The server now validates JWT secrets at startup and fails if default values are detected:

```javascript
// backend/config/environment.js
if (JWT_SECRET.includes('your-secret-key')) {
  throw new Error('JWT_SECRET contains default value');
}
```

### HTTPS/TLS Support
Production-ready HTTPS configuration with TLS 1.2+:

```javascript
// backend/server.js
const httpsOptions = {
  key: fs.readFileSync(process.env.HTTPS_KEY),
  cert: fs.readFileSync(process.env.HTTPS_CERT),
  minVersion: 'TLSv1.2',
  ciphers: 'ECDHE-RSA-AES128-GCM-SHA256:ECDHE-RSA-AES256-GCM-SHA384'
};
```

### Strict CORS Configuration
Origins are validated in production:

```javascript
app.use(cors({
  origin: (origin, callback) => {
    if (NODE_ENV !== 'production') return callback(null, true);
    if (allowedOrigins.includes(origin)) callback(null, true);
    else callback(new Error('Not allowed by CORS'));
  }
}));
```

### Security Headers (Helmet)
Comprehensive security headers including HSTS:

```javascript
app.use(helmet({
  hsts: {
    maxAge: 31536000,        // 1 year
    includeSubDomains: true,
    preload: true
  },
  contentSecurityPolicy: { /* ... */ },
  crossOriginOpenerPolicy: { policy: "same-origin" }
}));
```

---

## 🚀 Scalability Features

### Redis Integration
Distributed token blacklisting and session caching:

```javascript
// backend/services/redis.js
class TokenBlacklistService {
  async blacklistToken(token) { /* ... */ }
  async isBlacklisted(token) { /* ... */ }
  async storeRefreshToken(userId, token) { /* ... */ }
}
```

**With Redis** (recommended for multi-instance deployments):
```
REDIS_URL=redis://localhost:6379
```

**Without Redis** (single instance, uses in-memory fallback):
```
# REDIS_URL not set - uses in-memory storage
```

### Database Connection Retry
Exponential backoff for database connections:

```javascript
// backend/db.js
for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
  try {
    await pool.query('SELECT 1');
    return true;
  } catch (error) {
    const delay = RETRY_DELAY_BASE * Math.pow(2, attempt - 1);
    await new Promise(resolve => setTimeout(resolve, delay));
  }
}
```

### Graceful Shutdown
Proper handling of termination signals:

```javascript
// backend/server.js
process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));

async function gracefulShutdown(signal) {
  server.close(async () => {
    await pool.end();      // Close DB
    await closeRedis();    // Close Redis
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 30000); // Force after 30s
}
```

---

## 📊 Monitoring & Logging

### Health Check Endpoints

| Endpoint | Purpose |
|----------|---------|
| `/health` | Basic health check with version and uptime |
| `/ready` | Readiness check (includes DB connectivity) |
| `/live` | Liveness probe for K8s |

```bash
# Health check response
{
  "status": "ok",
  "timestamp": "2026-01-01T00:00:00.000Z",
  "version": "2.0.0",
  "uptime": 3600,
  "redis": true
}
```

### Structured Logging
JSON logging in production with log rotation:

```javascript
// Log files created:
logs/
├── error.log        # Error-level logs
├── combined.log     # All logs
├── access.log       # HTTP access logs
├── security.log     # Security events
├── exceptions.log   # Uncaught exceptions
└── rejections.log   # Unhandled promise rejections
```

### Audit Logging
Track important actions:

```javascript
logger.audit('user.login', userId, { ip: req.ip });
logger.audit('user.logout', userId, { allDevices: true });
logger.audit('password.change', userId);
```

---

## 🧪 Testing

### Test Coverage

```bash
# Run all tests with coverage
npm test

# Run unit tests only
npm run test:unit

# Run API integration tests
npm run test:api

# CI mode (max 2 workers)
npm run test:ci
```

### Test Files

| File | Tests | Coverage |
|------|-------|----------|
| `tests/auth.test.js` | 12 tests | Authentication middleware |
| `tests/api.test.js` | 23 tests | API endpoints |

### Security Tests

```javascript
// Security test examples
it('should include security headers', async () => {
  const res = await request(server).get('/health');
  expect(res.headers['x-content-type-options']).toBe('nosniff');
  expect(res.headers['strict-transport-security']).toBeDefined();
});

it('should reject tokens with wrong signature', async () => {
  const wrongToken = jwt.sign({ userId: 1 }, 'wrong-secret');
  const res = await request(server)
    .post('/api/code/analyze')
    .set('Authorization', `Bearer ${wrongToken}`);
  expect(res.status).toBe(401);
});
```

---

## ⚙️ Environment Configuration

### Required Variables

```bash
# Database
DB_USER=postgres
DB_PASSWORD=secure-password
DB_HOST=localhost
DB_PORT=5432
DB_NAME=aibuilder
DB_SSL=true

# JWT (CRITICAL - Generate strong secrets)
JWT_SECRET=$(openssl rand -base64 32)
JWT_REFRESH_SECRET=$(openssl rand -base64 32)

# Server
NODE_ENV=production
PORT=3001

# Redis (recommended)
REDIS_URL=redis://localhost:6379

# CORS (comma-separated)
CORS_ORIGIN=https://yourdomain.com
```

### Generate JWT Secrets

```bash
# Linux/macOS
openssl rand -base64 32

# Or use Node.js
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

---

## 🚀 Deployment Checklist

### Pre-Deployment

- [ ] Set strong JWT secrets (32+ characters)
- [ ] Configure production database
- [ ] Set up Redis (recommended for production)
- [ ] Configure CORS origins
- [ ] Generate SSL certificates
- [ ] Run all tests: `npm test`
- [ ] Verify test coverage: `npm test -- --coverage`

### Deployment

```bash
# 1. Install dependencies
npm install

# 2. Run database migrations
npm run migrate

# 3. Start in production mode
NODE_ENV=production npm start
```

### Post-Deployment

- [ ] Verify health endpoint: `curl https://yourdomain.com/health`
- [ ] Check readiness: `curl https://yourdomain.com/ready`
- [ ] Verify security headers
- [ ] Monitor error logs
- [ ] Set up log aggregation

---

## 📈 Performance Metrics

### Default Timeouts

| Component | Timeout |
|-----------|---------|
| Request | 30 seconds |
| Database connection | 5 seconds |
| Database idle | 30 seconds |
| Query | 30 seconds |

### Rate Limits

| Endpoint | Limit | Window |
|----------|-------|--------|
| Auth (login/signup) | 10 | 15 minutes |
| General API | 100 | 15 minutes |
| Authenticated user | 60 | 1 minute |
| Password reset | 3 | 1 hour |
| File upload | 50 | 1 hour |

### Rate Limit Headers

All responses include rate limit information:

```
X-RateLimit-Limit: 100
X-RateLimit-Remaining: 95
X-RateLimit-Reset: 1704067200
X-RateLimit-Window-Seconds: 900
```

---

## 🔄 Version History

### v2.0.0 (Current)
- ✅ JWT secret validation at startup
- ✅ Redis integration for token blacklisting
- ✅ Production HTTPS support
- ✅ Graceful shutdown handling
- ✅ Comprehensive health checks
- ✅ Structured JSON logging
- ✅ 35+ unit/integration tests
- ✅ X-RateLimit-* headers
- ✅ Enhanced security headers

### v1.0.0
- Basic authentication
- Project CRUD
- Code analysis
- Deployment endpoints

---

## 📞 Support

For production deployment issues:

1. Check logs in `backend/logs/`
2. Verify environment variables
3. Run health checks
4. Review test coverage reports

---

**Production Ready**: ✅ Yes  
**Last Updated**: January 2026  
**Version**: 2.0.0
