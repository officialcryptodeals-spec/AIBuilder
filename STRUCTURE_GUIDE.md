# 📁 Project Structure Guide - Phase 5 Reorganization

## Overview

The AIBuilder project has been reorganized for clean separation of concerns before integration testing. All frontend files are now in the `/frontend` directory and all backend files are in the `/backend` directory.

---

## Directory Structure

```
AIBuilder/
│
├── 📁 frontend/
│   ├── 37 page directories (each with code.html)
│   ├── enhanced_canvas.html (Advanced code editor)
│   ├── index.html (Homepage)
│   └── [All UI files and assets]
│
├── 📁 backend/
│   ├── server.js (Express.js server)
│   ├── db.js (Database connection)
│   ├── package.json (Dependencies)
│   ├── 📁 routes/
│   │   ├── auth.js (Authentication)
│   │   ├── projects.js (Project CRUD)
│   │   ├── code.js (Code analysis)
│   │   └── deploy.js (Deployment)
│   ├── 📁 scripts/
│   │   └── migrate.js (Database setup)
│   ├── README.md (API documentation)
│   └── .env.example (Configuration template)
│
├── 📁 node_modules/ (Backend dependencies - when installed)
│
├── 📄 index.html (Root - auto-redirects to /frontend/)
├── 📄 README.md (Main documentation)
├── 📄 SETUP_PHASE_5.md (Installation & setup guide)
├── 📄 INTEGRATION_COMPLETE.md (Full integration mapping)
├── 📄 SITEMAP.md (Site navigation structure)
├── 📄 QUICK_NAV.md (Quick navigation reference)
├── 📄 STRUCTURE_GUIDE.md (This file)
│
├── create_missing_pages.py (Utility script)
├── generate_pages.py (Utility script)
└── integration_map.py (Utility script)
```

---

## Frontend Pages (37 Total)

All pages are located in `/frontend/` with the following structure:

```
frontend/
├── welcome_&_onboarding_1/code.html
├── welcome_&_onboarding_2/code.html (Homepage)
├── sign_in/code.html
├── sign_up/code.html
├── onboarding_tour/code.html
├── project_dashboard/code.html
├── app_generation_canvas_1/code.html (Main canvas)
├── app_generation_canvas_2/code.html
├── app_generation_canvas_3/code.html
├── prompt_optimizer_dashboard_1/code.html
├── prompt_optimizer_dashboard_2/code.html
├── testing_&_iteration_suite_1/code.html
├── testing_&_iteration_suite_2/code.html
├── testing_&_iteration_suite_3/code.html
├── code_refactor_&_deploy/code.html
├── generated_app_preview_(web)_1/code.html
├── generated_app_preview_(web)_2/code.html
├── deployment_&_scaling_pipeline_1/code.html
├── deployment_&_scaling_pipeline_2/code.html
├── team_collaboration_management/code.html
├── team_collaboration_pro/code.html
├── marketplace_&_community_hub_1/code.html
├── marketplace_&_community_hub_2/code.html
├── marketplace_pro/code.html
├── integrations_&_extensions_1/code.html
├── integrations_&_extensions_2/code.html
├── community_user_profile_1/code.html
├── community_user_profile_2/code.html
├── global_user_settings_1/code.html
├── global_user_settings_2/code.html
├── notifications_center/code.html
├── billing_&_subscription_management/code.html
├── ecosystem_admin_panel/code.html
├── security_audit_/_compliance_dashboard/code.html
├── security_audit_/code.html
├── help_&_support_/_faq/code.html
├── help_&_support_/code.html
├── enhanced_canvas.html (Advanced editor)
└── index.html (Redirects to welcome_&_onboarding_2)
```

---

## Backend API Structure

### Server Files
- **server.js** - Express.js server setup, middleware, route mounting
- **db.js** - PostgreSQL connection pool configuration
- **package.json** - npm dependencies

### Route Files
All routes use JWT authentication middleware for protected endpoints:

- **routes/auth.js** - User authentication
  - `POST /api/auth/signup` - Register new user
  - `POST /api/auth/signin` - Login user
  - `GET /api/auth/me` - Get current user

- **routes/projects.js** - Project management
  - `GET /api/projects` - List all projects
  - `GET /api/projects/:id` - Get specific project
  - `POST /api/projects` - Create project
  - `PUT /api/projects/:id` - Update project
  - `DELETE /api/projects/:id` - Delete project

- **routes/code.js** - Code analysis & refactoring
  - `POST /api/code/analyze` - Slop Scanner analysis
  - `POST /api/code/refactor` - Auto-fix code issues
  - `POST /api/code/save` - Save code version
  - `GET /api/code/history/:projectId` - Code history

- **routes/deploy.js** - Deployment management
  - `POST /api/deploy/vercel` - Deploy to Vercel
  - `POST /api/deploy/expo` - Deploy to Expo
  - `GET /api/deploy/history/:projectId` - Deployment history

### Database Files
- **scripts/migrate.js** - Database schema creation and sample data

---

## Key Changes from Previous Structure

| Aspect | Before | After |
|--------|--------|-------|
| Frontend Files | Root level (scattered) | `/frontend/` folder |
| Backend Files | `backend/` folder | `backend/` folder (unchanged) |
| Path Format | Absolute (`/page/code.html`) | Relative (`../page/code.html`) |
| Root Index | In `/frontend/` | Root level, auto-redirects |
| Documentation | Various locations | Root level only |

---

## Navigation Reference

### Frontend Homepage
```
http://localhost:9000/frontend/welcome_&_onboarding_2/code.html
```
Or simply:
```
http://localhost:9000/
```
(Automatically redirects via root index.html)

### Main Canvas
```
http://localhost:9000/frontend/app_generation_canvas_1/code.html
```

### Enhanced Code Editor
```
http://localhost:9000/frontend/enhanced_canvas.html
```

### Dashboard
```
http://localhost:9000/frontend/project_dashboard/code.html
```

---

## Internal Page Links

All page-to-page links within the frontend use **relative paths**:

```html
<!-- Example: Link from one page to another -->
<a href="../project_dashboard/code.html">Dashboard</a>
<a href="../app_generation_canvas_1/code.html">Canvas</a>
<a href="../sign_in/code.html">Log In</a>
```

This ensures pages work correctly from any location in the frontend directory.

---

## Backend Setup

### Install Dependencies
```bash
cd backend
npm install
```

### Configure Environment
Create `.env` file in the `backend/` directory:
```bash
cp .env.example .env
# Edit .env with your database credentials
```

### Run Database Migration
```bash
npm run migrate
```

### Start Server
```bash
npm start
# Server runs on http://localhost:3001
```

---

## File Sizes & Statistics

| Component | Count | Details |
|-----------|-------|---------|
| Frontend Pages | 37 | Each with code.html |
| Advanced Editors | 1 | enhanced_canvas.html |
| Backend Files | 9 | js, json, etc. |
| Database Tables | 7 | users, projects, etc. |
| API Endpoints | 20+ | Fully implemented |
| Documentation | 5 | Markdown files |
| Utility Scripts | 3 | Python helpers |

---

## Accessing Files

### From Browser
```
Frontend: http://localhost:9000/frontend/
Backend: http://localhost:3001/api/
```

### From File System
```
Frontend: /workspaces/AIBuilder/frontend/
Backend: /workspaces/AIBuilder/backend/
Docs: /workspaces/AIBuilder/*.md
```

---

## Integration Testing Checklist

- [ ] All frontend pages load correctly
- [ ] Internal navigation links work
- [ ] Backend server starts without errors
- [ ] Database migrations complete successfully
- [ ] API endpoints respond to requests
- [ ] Authentication system works
- [ ] Code analysis features function
- [ ] Enhanced canvas displays properly

---

## Common Issues & Solutions

### Port Already in Use
```bash
# Check what's using the port
lsof -i :3001

# Kill the process
kill -9 <PID>
```

### Database Connection Error
```bash
# Verify PostgreSQL is running
psql -U postgres -c "SELECT 1"

# Run migration again
cd backend && npm run migrate
```

### Page Links Not Working
- Verify you're accessing pages from `/frontend/` path
- Check browser console for error messages
- Ensure relative paths start with `../`

### Backend Not Responding
```bash
# Check if server is running
curl http://localhost:3001/health

# Check .env file has correct credentials
cat backend/.env
```

---

## Next Steps (Phase 5C)

1. **Frontend-Backend Integration**
   - Connect Canvas pages to API endpoints
   - Implement real authentication flow
   - Add persistent data storage

2. **Testing**
   - Integration tests
   - API tests
   - UI tests

3. **Deployment**
   - Deploy frontend
   - Deploy backend
   - Configure database

4. **Additional Features**
   - WebSocket collaboration
   - File uploads
   - Real deployment APIs
   - Payment processing

---

## File Modification Guide

### To Update Frontend Pages
1. Edit files in `/frontend/page_name/code.html`
2. All relative links should start with `../`
3. Test navigation after changes

### To Update Backend
1. Edit files in `/backend/`
2. Test API endpoints with curl or Postman
3. Check `backend/README.md` for endpoint documentation

### To Update Documentation
1. Edit `.md` files at root level
2. Keep them in sync with code changes
3. Reference file paths for clarity

---

## Resources

- [Main README.md](./README.md) - Complete project overview
- [SETUP_PHASE_5.md](./SETUP_PHASE_5.md) - Installation and setup
- [backend/README.md](./backend/README.md) - API documentation
- [INTEGRATION_COMPLETE.md](./INTEGRATION_COMPLETE.md) - Integration mapping
- [SITEMAP.md](./SITEMAP.md) - Site structure reference

---

**Last Updated**: January 8, 2026  
**Phase**: 5A & 5B Complete - Ready for Phase 5C  
**Status**: ✅ Clean directory structure ready for integration
