# AI Builder Backend v2.0

Backend API for AI Builder - Code generation, analysis, and deployment platform.

## 🚀 What's New in v2.0

### Security Enhancements
- **Helmet** - Security headers middleware
- **Rate Limiting** - Brute force protection (auth: 10 req/15min, API: 100 req/15min)
- **Input Validation** - Joi-based request validation with detailed error messages
- **Password Strength** - Enforces strong passwords (8+ chars, uppercase, lowercase, number, special char)
- **Account Lockout** - Auto-lock after 5 failed login attempts
- **Token Versioning** - Refresh tokens invalidated on password change

### Performance Improvements
- **Compression** - Gzip response compression
- **Request ID** - Unique ID for each request for debugging
- **Structured Logging** - Winston-based logging with file rotation
- **Pagination** - All list endpoints support pagination

### New Features
- **Refresh Tokens** - Access token refresh mechanism
- **Profile Management** - Update profile and change password endpoints
- **Soft Delete** - Projects can be archived and restored
- **Bulk Operations** - Archive/restore multiple projects at once
- **Project Search** - Search projects by name, description, or prompt
- **Code Metrics** - Cyclomatic complexity and line counts
- **Multi-language Analysis** - JavaScript, TypeScript, Python, Java, SQL
- **Deployment Status** - Real-time deployment tracking
- **Deployment Logs** - Streaming deployment logs
- **Rollback** - Rollback to previous deployments

## 📁 Project Structure

```
backend/
├── server.js              # Main Express app
├── db.js                  # Database connection pool
├── package.json           # Dependencies
├── .env.example           # Environment variables template
├── middleware/
│   ├── index.js           # Middleware exports
│   ├── auth.js            # Authentication & authorization
│   ├── errorHandler.js    # Error handling middleware
│   ├── logger.js          # Winston logger
│   ├── rateLimiter.js     # Rate limiting
│   └── validation.js      # Input validation
├── routes/
│   ├── auth.js            # Authentication endpoints
│   ├── projects.js        # Project CRUD endpoints
│   ├── code.js            # Code analysis & version control
│   └── deploy.js          # Deployment endpoints
└── scripts/
    └── migrate.js         # Database migration script
```

## 🛠️ Installation

### 1. Install Dependencies
```bash
cd backend
npm install
```

### 2. Configure Environment
```bash
cp .env.example .env
```

Edit `.env`:
```env
# Database
# Option 1: Standard PostgreSQL
DB_USER=postgres
DB_PASSWORD=your_password
DB_HOST=localhost
DB_PORT=5432
DB_NAME=aibuilder

# Option 2: Supabase / Cloud Provider
# DATABASE_URL=postgres://user:pass@host:5432/db

# JWT (IMPORTANT: Change these in production!)
JWT_SECRET=your-super-secret-jwt-key-min-32-characters
JWT_REFRESH_SECRET=your-super-secret-refresh-key

# Server
PORT=3001
NODE_ENV=development
```

### 3. Setup Database
```bash
npm run migrate
```

### 4. Start Server
```bash
# Development with auto-reload
npm run dev

# Production
npm start
```

Server will start on `http://localhost:3001`

## 🔐 Authentication API

### Register
```bash
POST /api/auth/signup
Content-Type: application/json

{
  "email": "user@example.com",
  "name": "John Doe",
  "password": "SecureP@ss123"
}
```

### Login
```bash
POST /api/auth/signin
Content-Type: application/json

{
  "email": "user@example.com",
  "password": "SecureP@ss123"
}
```

Response includes `accessToken` and `refreshToken`.

### Refresh Token
```bash
POST /api/auth/refresh
Content-Type: application/json

{
  "refreshToken": "your-refresh-token"
}
```

### Get Profile
```bash
GET /api/auth/me
Authorization: Bearer <access-token>
```

### Update Profile
```bash
PUT /api/auth/profile
Authorization: Bearer <access-token>
Content-Type: application/json

{
  "name": "New Name",
  "avatarUrl": "https://example.com/avatar.png"
}
```

### Change Password
```bash
PUT /api/auth/password
Authorization: Bearer <access-token>
Content-Type: application/json

{
  "currentPassword": "oldpassword",
  "newPassword": "NewSecureP@ss123"
}
```

## 📂 Projects API

### List Projects (with pagination & search)
```bash
GET /api/projects?page=1&limit=20&search=react&status=draft&sort=updated_at&order=desc
Authorization: Bearer <access-token>
```

### Get Project
```bash
GET /api/projects/:id
Authorization: Bearer <access-token>
```

### Create Project
```bash
POST /api/projects
Authorization: Bearer <access-token>
Content-Type: application/json

{
  "name": "My New Project",
  "description": "Project description",
  "prompt": "Create a React app with Tailwind CSS",
  "tech_stack": "react,tailwind,typescript"
}
```

### Update Project
```bash
PUT /api/projects/:id
Authorization: Bearer <access-token>
Content-Type: application/json

{
  "name": "Updated Name",
  "status": "ready"
}
```

### Archive (Soft Delete)
```bash
DELETE /api/projects/:id
Authorization: Bearer <access-token>
```

### Restore
```bash
POST /api/projects/:id/restore
Authorization: Bearer <access-token>
```

### Bulk Operations
```bash
POST /api/projects/bulk
Authorization: Bearer <access-token>
Content-Type: application/json

{
  "action": "archive",  // archive, restore, delete
  "projectIds": ["uuid-1", "uuid-2", "uuid-3"]
}
```

### Get Stats
```bash
GET /api/projects/stats/summary
Authorization: Bearer <access-token>
```

## 🔍 Code Analysis API

### Analyze Code
```bash
POST /api/code/analyze
Authorization: Bearer <access-token>
Content-Type: application/json

{
  "code": "const x = 5; console.log(x);",
  "language": "javascript"
}
```

### Refactor Code
```bash
POST /api/code/refactor
Authorization: Bearer <access-token>
Content-Type: application/json

{
  "code": "var x = 5;",
  "language": "javascript",
  "issues": [{"rule": "no-var"}],
  "autoApply": true
}
```

### Save Code Version
```bash
POST /api/code/save
Authorization: Bearer <access-token>
Content-Type: application/json

{
  "projectId": "uuid",
  "code": "...",
  "language": "javascript",
  "version": "1.0.1",
  "message": "Fixed bug in login"
}
```

### Get Code History
```bash
GET /api/code/history/:projectId?page=1&limit=20
Authorization: Bearer <access-token>
```

### Compare Versions
```bash
GET /api/code/compare/:versionId1/:versionId2
Authorization: Bearer <access-token>
```

### Get Code Metrics
```bash
GET /api/code/metrics/:projectId
Authorization: Bearer <access-token>
```

## 🚀 Deployment API

### Deploy to Vercel
```bash
POST /api/deploy/vercel
Authorization: Bearer <access-token>
Content-Type: application/json

{
  "projectId": "uuid",
  "projectName": "my-app",
  "code": "...",
  "settings": {
    "framework": "nextjs",
    "installCommand": "npm install",
    "buildCommand": "npm run build",
    "outputDirectory": ".next"
  }
}
```

### Deploy to Expo
```bash
POST /api/deploy/expo
Authorization: Bearer <access-token>
Content-Type: application/json

{
  "projectId": "uuid",
  "projectName": "my-mobile-app",
  "code": "...",
  "settings": {
    "privacy": "public",
    "platforms": ["ios", "android"]
  }
}
```

### Get Deployment Status
```bash
GET /api/deploy/status/:deploymentId
Authorization: Bearer <access-token>
```

### Get Deployment Logs
```bash
GET /api/deploy/logs/:deploymentId
Authorization: Bearer <access-token>
```

### Get Deployment History
```bash
GET /api/deploy/history/:projectId?page=1&limit=20
Authorization: Bearer <access-token>
```

### Cancel Deployment
```bash
POST /api/deploy/cancel/:deploymentId
Authorization: Bearer <access-token>
```

### Rollback Deployment
```bash
POST /api/deploy/rollback/:deploymentId
Authorization: Bearer <access-token>
```

## 🏥 Health Check

```bash
GET /health
```

Response:
```json
{
  "status": "ok",
  "timestamp": "2026-01-01T00:00:00.000Z",
  "version": "2.0.0"
}
```

## 📊 API Info

```bash
GET /api
```

## 🔒 Security Best Practices

1. **Never commit `.env` files**
2. **Use strong JWT secrets** (32+ random characters)
3. **Enable HTTPS in production**
4. **Rotate tokens regularly**
5. **Monitor failed login attempts**

## 📝 Database Schema

### Users
- id, email, name, password_hash, avatar_url, plan, token_version, failed_attempts, lockout_until, created_at, updated_at

### Projects
- id, user_id, name, description, prompt, tech_stack, status, deleted_at, created_at, updated_at

### Code Versions
- id, project_id, code, language, version, commit_message, updated_by, created_at

### Deployments
- id, project_id, platform, status, url, deployment_id, settings, completed_at, created_at

### Team Members
- id, project_id, user_id, role, created_at

### Marketplace Templates
- id, user_id, name, description, code, price, category, downloads, rating, created_at, updated_at

## 🧪 Testing

```bash
# Run tests
npm test

# Run tests with coverage
npm test -- --coverage
```

## 📦 Dependencies

### Core
- `express` - Web framework
- `pg` - PostgreSQL driver
- `bcryptjs` - Password hashing
- `jsonwebtoken` - JWT tokens

### Security
- `helmet` - Security headers
- `express-rate-limit` - Rate limiting
- `express-validator` - Input validation
- `joi` - Schema validation

### Performance
- `compression` - Gzip compression
- `winston` - Logging

### Utilities
- `uuid` - Unique ID generation
- `ioredis` - Redis client (for caching)
- `axios` - HTTP client

## 📄 License

MIT

## 🤝 Contributing

1. Fork the repository
2. Create a feature branch
3. Commit changes
4. Push to the branch
5. Open a Pull Request
