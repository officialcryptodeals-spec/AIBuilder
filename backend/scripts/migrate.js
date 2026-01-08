const { Pool } = require('pg');
require('dotenv').config();

const pool = new Pool({
  user: process.env.DB_USER || 'postgres',
  password: process.env.DB_PASSWORD || 'password',
  host: process.env.DB_HOST || 'localhost',
  port: process.env.DB_PORT || 5432,
  database: 'postgres' // Connect to default database first
});

const createDatabaseSQL = `CREATE DATABASE aibuilder;`;

const createTablesSQL = `
-- Users table (updated with new fields)
CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  email VARCHAR(255) UNIQUE NOT NULL,
  name VARCHAR(255) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  avatar_url VARCHAR(255),
  plan VARCHAR(50) DEFAULT 'free',
  token_version INTEGER DEFAULT 1,
  failed_attempts INTEGER DEFAULT 0,
  lockout_until TIMESTAMP,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Projects table (updated with soft delete)
CREATE TABLE IF NOT EXISTS projects (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name VARCHAR(255) NOT NULL,
  description TEXT,
  prompt TEXT,
  tech_stack VARCHAR(255),
  status VARCHAR(50) DEFAULT 'draft',
  deleted_at TIMESTAMP,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Code versions table (updated with commit message and updated_by)
CREATE TABLE IF NOT EXISTS code_versions (
  id SERIAL PRIMARY KEY,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  language VARCHAR(50) DEFAULT 'javascript',
  version VARCHAR(50),
  commit_message TEXT,
  updated_by INTEGER REFERENCES users(id),
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Deployments table (updated with settings)
CREATE TABLE IF NOT EXISTS deployments (
  id SERIAL PRIMARY KEY,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  platform VARCHAR(50),
  status VARCHAR(50),
  url VARCHAR(255),
  deployment_id VARCHAR(255),
  settings JSONB,
  completed_at TIMESTAMP,
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Team members table
CREATE TABLE IF NOT EXISTS team_members (
  id SERIAL PRIMARY KEY,
  project_id INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role VARCHAR(50) DEFAULT 'editor',
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  UNIQUE(project_id, user_id)
);

-- Marketplace templates table
CREATE TABLE IF NOT EXISTS marketplace_templates (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name VARCHAR(255) NOT NULL,
  description TEXT,
  code TEXT NOT NULL,
  price DECIMAL(10, 2),
  category VARCHAR(50),
  downloads INTEGER DEFAULT 0,
  rating DECIMAL(3, 2),
  created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Create indexes
CREATE INDEX IF NOT EXISTS idx_projects_user_id ON projects(user_id);
CREATE INDEX IF NOT EXISTS idx_projects_user_deleted ON projects(user_id, deleted_at);
CREATE INDEX IF NOT EXISTS idx_code_versions_project_id ON code_versions(project_id);
CREATE INDEX IF NOT EXISTS idx_deployments_project_id ON deployments(project_id);
CREATE INDEX IF NOT EXISTS idx_deployments_deployment_id ON deployments(deployment_id);
CREATE INDEX IF NOT EXISTS idx_team_members_project_id ON team_members(project_id);
CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
`;

async function migrate() {
  try {
    console.log('🔧 Starting database migration...');
    console.log('Database:', process.env.DB_NAME || 'aibuilder');

    // Try to create database (may fail if it already exists)
    try {
      console.log('📝 Creating aibuilder database...');
      await pool.query(createDatabaseSQL);
      console.log('✅ Database created');
    } catch (error) {
      if (error.code === '42P04') {
        console.log('ℹ️  Database already exists, skipping creation');
      } else {
        throw error;
      }
    }

    // Connect to aibuilder database for creating tables
    const aibuilderPool = new Pool({
      user: process.env.DB_USER || 'postgres',
      password: process.env.DB_PASSWORD || 'password',
      host: process.env.DB_HOST || 'localhost',
      port: process.env.DB_PORT || 5432,
      database: process.env.DB_NAME || 'aibuilder'
    });

    console.log('📝 Creating tables...');
    await aibuilderPool.query(createTablesSQL);
    console.log('✅ Tables created successfully');

    // Check if we need to add new columns to existing tables
    console.log('📝 Checking for existing tables and columns...');
    
    // Add new columns if they don't exist (for existing databases)
    const columnAdditions = [
      { table: 'users', columns: [
        'token_version INTEGER DEFAULT 1',
        'failed_attempts INTEGER DEFAULT 0',
        'lockout_until TIMESTAMP'
      ]},
      { table: 'projects', columns: [
        'deleted_at TIMESTAMP'
      ]},
      { table: 'code_versions', columns: [
        'commit_message TEXT',
        'updated_by INTEGER REFERENCES users(id)'
      ]},
      { table: 'deployments', columns: [
        'settings JSONB',
        'completed_at TIMESTAMP'
      ]}
    ];

    for (const tableInfo of columnAdditions) {
      for (const columnDef of tableInfo.columns) {
        const columnName = columnDef.split(' ')[0];
        try {
          await aibuilderPool.query(`ALTER TABLE ${tableInfo.table} ADD COLUMN IF NOT EXISTS ${columnDef}`);
          console.log(`  ✓ Added column ${columnName} to ${tableInfo.table}`);
        } catch (error) {
          if (error.code === '42701') { // Duplicate column
            console.log(`  ℹ️  Column ${columnName} already exists in ${tableInfo.table}`);
          } else {
            throw error;
          }
        }
      }
    }

    // Insert sample data if database is empty
    console.log('📝 Checking for sample data...');
    const userCount = await aibuilderPool.query('SELECT COUNT(*) FROM users');
    
    if (parseInt(userCount.rows[0].count) === 0) {
      console.log('📝 Inserting sample data...');
      
      const bcrypt = require('bcryptjs');
      const hashedPassword = await bcrypt.hash('demo123', 12);
      
      const sampleUser = await aibuilderPool.query(
        `INSERT INTO users (email, name, password_hash, plan, token_version) 
         VALUES ($1, $2, $3, $4, 1) 
         RETURNING id`,
        ['demo@aibuilder.com', 'Demo User', hashedPassword, 'pro']
      );

      if (sampleUser.rows.length > 0) {
        const userId = sampleUser.rows[0].id;

        await aibuilderPool.query(
          `INSERT INTO projects (user_id, name, description, prompt, tech_stack) 
           VALUES ($1, $2, $3, $4, $5)`,
          [userId, 'Sample Project', 'Your first AI-generated project', 'Create a React app', 'react,tailwind,js']
        );

        console.log('✅ Sample data inserted');
      }
    } else {
      console.log('ℹ️  Database already has users, skipping sample data');
    }

    await aibuilderPool.end();
    console.log('');
    console.log('✅ Database migration completed successfully!');
    console.log('');
    console.log('🚀 Ready to start: npm start');
    console.log('');
    console.log('📋 Next steps:');
    console.log('   1. Update your .env file with database credentials');
    console.log('   2. Run: npm run migrate');
    console.log('   3. Run: npm start');
  } catch (error) {
    console.error('❌ Migration failed:', error.message);
    console.error(error.stack);
    process.exit(1);
  } finally {
    await pool.end();
  }
}

migrate();

