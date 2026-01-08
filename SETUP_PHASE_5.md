# 🚀 AI Builder - Phase 5 Setup Guide

## ✅ What's Been Built (Phase 5A & 5B)

### **Backend Infrastructure** ✅
- Node.js/Express API server (port 3001)
- PostgreSQL database with 7 tables
- JWT authentication system
- RESTful API endpoints for all major features
- Slop Scanner code analysis engine

### **Database Schema** ✅
- Users (auth & profile)
- Projects (CRUD)
- Code Versions (history)
- Deployments (tracking)
- Team Members (collaboration)
- Marketplace Templates (selling)

### **API Endpoints** ✅
**Auth**
- `POST /api/auth/signup` - Register
- `POST /api/auth/signin` - Login
- `GET /api/auth/me` - Current user

**Projects**
- `GET /api/projects` - List all
- `POST /api/projects` - Create
- `PUT /api/projects/:id` - Update
- `DELETE /api/projects/:id` - Delete

**Code**
- `POST /api/code/analyze` - Slop Scanner
- `POST /api/code/refactor` - Auto-fix
- `POST /api/code/save` - Save version
- `GET /api/code/history/:projectId` - History

**Deployment**
- `POST /api/deploy/vercel` - Deploy web
- `POST /api/deploy/expo` - Deploy mobile
- `GET /api/deploy/history/:projectId` - History

### **Enhanced Canvas** ✅
- Real code editor with syntax highlighting
- Live preview rendering (React components)
- Line numbers + scroll sync
- Device size selector (desktop/tablet/mobile)
- Format & copy code buttons
- Real-time analysis panel
- Auto-preview on code change

---

## 📦 Installation & Setup

### **Step 1: Install Backend Dependencies**

```bash
cd backend
npm install
```

Expected output:
```
added 150 packages
```

### **Step 2: Setup PostgreSQL Database**

You have two options:

**Option A: Use Docker (Easiest)**
```bash
docker run --name aibuilder-postgres \
  -e POSTGRES_USER=postgres \
  -e POSTGRES_PASSWORD=password \
  -e POSTGRES_DB=aibuilder \
  -p 5432:5432 \
  -d postgres:15
```

**Option B: Use Local PostgreSQL**
```bash
# If you have postgres installed
createdb aibuilder
createuser postgres  # if needed
```

### **Step 3: Create Backend .env File**

```bash
cd backend
cp .env.example .env
```

Edit `.env`:
```
DB_USER=postgres
DB_PASSWORD=password
DB_HOST=localhost
DB_PORT=5432
DB_NAME=aibuilder
JWT_SECRET=your-secret-key-change-in-production
PORT=3001
NODE_ENV=development
```

### **Step 4: Run Database Migration**

```bash
npm run migrate
```

Expected output:
```
🔧 Starting database migration...
📝 Creating aibuilder database...
ℹ️  Database already exists, skipping creation
📝 Creating tables...
✅ Tables created successfully
📝 Inserting sample data...
✅ Sample data inserted
✅ Database migration completed successfully!
🚀 Ready to start: npm start
```

### **Step 5: Start Backend Server**

```bash
npm start
# OR for development with auto-reload:
npm run dev
```

Expected output:
```
🚀 AI Builder Backend running on port 3001
📍 Health check: http://localhost:3001/health
🔗 API docs: http://localhost:3001/api
```

### **Step 6: Test API Health**

```bash
curl http://localhost:3001/health
```

Should return:
```json
{"status":"ok","timestamp":"2026-01-08T..."}
```

---

## 🎯 Testing the System

### **Test 1: Create User Account**

```bash
curl -X POST http://localhost:3001/api/auth/signup \
  -H "Content-Type: application/json" \
  -d '{
    "email":"user@example.com",
    "name":"Test User",
    "password":"password123"
  }'
```

Response:
```json
{
  "user": {"id": 1, "email": "user@example.com", "name": "Test User"},
  "token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  "message": "User created successfully"
}
```

### **Test 2: Analyze Code**

```bash
curl -X POST http://localhost:3001/api/code/analyze \
  -H "Content-Type: application/json" \
  -d '{
    "code":"var x = 5; console.log(x);",
    "language":"javascript"
  }'
```

Response:
```json
{
  "issues": [
    {
      "line": 1,
      "severity": "warning",
      "rule": "no-console",
      "message": "Remove console.log statements in production code",
      "suggestion": "Use proper logging library instead"
    },
    {
      "line": 1,
      "severity": "warning",
      "rule": "no-var",
      "message": "Use const or let instead of var",
      "suggestion": "Replace var with const for immutable variables"
    }
  ],
  "summary": {"total": 2, "critical": 0, "warning": 2, "info": 0}
}
```

### **Test 3: Enhanced Canvas**

1. Open browser to: `http://localhost:9000/enhanced_canvas.html`
2. Modify code in editor
3. Preview updates in real-time
4. Click "Analyze Code" button
5. See issues and suggestions

---

## 🔄 Frontend Integration (Next Steps)

To connect the Canvas to the backend:

1. **Add API client** to Canvas:
```javascript
const API_BASE = 'http://localhost:3001/api';
const token = localStorage.getItem('auth_token');

async function analyzeCode(code) {
  const response = await fetch(`${API_BASE}/code/analyze`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${token}`
    },
    body: JSON.stringify({code, language: 'javascript'})
  });
  return response.json();
}
```

2. **Add authentication flow**:
```javascript
// Sign up
async function signup(email, name, password) {
  const response = await fetch(`${API_BASE}/auth/signup`, {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({email, name, password})
  });
  const {token} = await response.json();
  localStorage.setItem('auth_token', token);
}
```

3. **Add project operations**:
```javascript
// Create project
async function createProject(name, description) {
  const response = await fetch(`${API_BASE}/projects`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${localStorage.getItem('auth_token')}`
    },
    body: JSON.stringify({name, description})
  });
  return response.json();
}
```

---

## 📊 Architecture Overview

```
┌─────────────────────────────────────────────────────┐
│                   Frontend (Port 9000)              │
├─────────────────────────────────────────────────────┤
│  37 Pages + Enhanced Canvas + Code Editor           │
│  - Live Preview Rendering                           │
│  - Slop Scanner UI                                  │
│  - Code Refactoring Interface                       │
└──────────────────┬──────────────────────────────────┘
                   │ HTTP/REST API
                   │
┌──────────────────▼──────────────────────────────────┐
│             Backend (Port 3001)                     │
├─────────────────────────────────────────────────────┤
│  Express.js API Server                              │
│  - Auth (JWT, bcrypt)                              │
│  - Projects CRUD                                    │
│  - Code Analysis (Slop Scanner)                     │
│  - Deployment APIs                                  │
│  - File Upload                                      │
└──────────────────┬──────────────────────────────────┘
                   │ SQL
                   │
┌──────────────────▼──────────────────────────────────┐
│         PostgreSQL Database (Port 5432)             │
├─────────────────────────────────────────────────────┤
│  - Users & Authentication                           │
│  - Projects & Code Versions                         │
│  - Deployments & Team Members                       │
│  - Marketplace Templates                            │
└─────────────────────────────────────────────────────┘
```

---

## 🧪 Slop Scanner Features

Detects:
- **Security**: SQL injection, hardcoded secrets, input validation
- **Best Practices**: var usage, console.log, error handling
- **Performance**: React.memo optimization opportunities
- **Code Quality**: Missing error handling, improper patterns

---

## 📚 File Structure

```
AIBuilder/
├── backend/                    # NEW: Express API
│   ├── server.js              # Main app
│   ├── db.js                  # Database connection
│   ├── package.json           # Dependencies
│   ├── .env                   # Configuration
│   ├── routes/
│   │   ├── auth.js            # Authentication
│   │   ├── projects.js        # Projects CRUD
│   │   ├── code.js            # Code analysis & refactor
│   │   └── deploy.js          # Deployments
│   ├── scripts/
│   │   └── migrate.js         # Database setup
│   └── README.md              # API documentation
├── enhanced_canvas.html       # NEW: Advanced editor
├── app_generation_canvas_1/   # Existing: Main canvas
├── project_dashboard/         # Existing: Projects hub
└── [35 more pages]
```

---

## ⚡ Quick Start Command Summary

```bash
# 1. Setup backend
cd backend
npm install
npm run migrate

# 2. Start backend
npm start
# Server runs on http://localhost:3001

# 3. Start frontend (in new terminal)
cd /workspaces/AIBuilder
python3 -m http.server 9000
# Frontend runs on http://localhost:9000

# 4. Access pages
# Homepage: http://localhost:9000/welcome_&_onboarding_2/code.html
# Enhanced Canvas: http://localhost:9000/enhanced_canvas.html
# Test API: curl http://localhost:3001/health
```

---

## 🚀 What's Working Now

✅ **Backend API** - Full REST API for all operations  
✅ **Database** - PostgreSQL with 7 tables  
✅ **Code Editor** - Advanced editor with syntax highlighting  
✅ **Live Preview** - Real-time React component preview  
✅ **Slop Scanner** - Code analysis engine  
✅ **Authentication** - JWT-based auth system  

---

## 🔜 What's Next (Phase 5C)

- [ ] Connect frontend Canvas to backend APIs
- [ ] Add persistent authentication (store tokens)
- [ ] Real project CRUD operations
- [ ] File upload integration
- [ ] Vercel/Expo API integration
- [ ] WebSocket for real-time collaboration
- [ ] Payment processing (Stripe)
- [ ] Mobile app (React Native)

---

## 🆘 Troubleshooting

**Port 3001 already in use:**
```bash
lsof -i :3001  # Find process
kill -9 <PID>   # Kill it
```

**Database connection error:**
```bash
# Check PostgreSQL is running
psql -U postgres -c "SELECT 1"
# Then run migration again
npm run migrate
```

**Preview not updating:**
```javascript
// Check browser console for errors
// Verify React is loaded: typeof React !== 'undefined'
```

---

**Status**: ✅ Backend Infrastructure Complete  
**Frontend Integration**: Ready to connect  
**Server Port**: 3001 (Backend) + 9000 (Frontend)
