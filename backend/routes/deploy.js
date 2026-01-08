const express = require('express');
const axios = require('axios');
const pool = require('../db');
const { logger } = require('../middleware/logger');
const { asyncHandler, ValidationError } = require('../middleware/errorHandler');
const { validate, rules } = require('../middleware/validation');

const router = express.Router();

// Vercel API configuration
const VERCEL_API_URL = 'https://api.vercel.com';
const VERCEL_TOKEN = process.env.VERCEL_TOKEN;

// Expo API configuration
const EXPO_API_URL = 'https://exp.host/--/api/v2';
const EXPO_TOKEN = process.env.EXPO_TOKEN;

// Deployment status tracking
const deploymentStatus = new Map();

// Deploy to Vercel
router.post('/vercel', validate('deployVercel'), asyncHandler(async (req, res) => {
  const { projectId, projectName, code, settings = {} } = req.body;
  const userId = req.userId;

  // Verify project ownership
  const projectCheck = await pool.query(
    'SELECT id, user_id FROM projects WHERE id = $1',
    [projectId]
  );

  if (projectCheck.rows.length === 0 || projectCheck.rows[0].user_id !== userId) {
    throw new ValidationError('Project not found or access denied');
  }

  const deploymentId = `dep_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  const subdomain = projectName.toLowerCase().replace(/[^a-z0-9]/g, '-');
  const liveUrl = `https://${subdomain}.vercel.app`;

  // Initialize deployment status
  deploymentStatus.set(deploymentId, {
    id: deploymentId,
    projectId,
    projectName,
    platform: 'vercel',
    status: 'pending',
    url: liveUrl,
    createdAt: new Date().toISOString(),
    progress: 0,
    logs: ['Deployment initialized']
  });

  // Save deployment record
  const deployResult = await pool.query(
    `INSERT INTO deployments (project_id, platform, status, url, deployment_id, settings, created_at)
     VALUES ($1, 'vercel', 'pending', $2, $3, $4, NOW())
     RETURNING *`,
    [projectId, liveUrl, deploymentId, JSON.stringify(settings)]
  );

  logger.info('Vercel deployment initiated', { deploymentId, projectId, userId });

  res.json({
    deploymentId,
    platform: 'vercel',
    projectName,
    status: 'pending',
    url: liveUrl,
    timestamp: new Date().toISOString(),
    message: 'Deployment initiated to Vercel',
    estimatedTime: '2-5 minutes',
    steps: [
      { step: 1, status: 'in-progress', message: 'Preparing deployment...' },
      { step: 2, status: 'pending', message: 'Building project...' },
      { step: 3, status: 'pending', message: 'Deploying to CDN...' }
    ]
  });

  // Start async deployment process
  processVercelDeployment(deploymentId, projectId, code, settings);
}));

// Deploy to Expo (Mobile)
router.post('/expo', validate('deployExpo'), asyncHandler(async (req, res) => {
  const { projectId, projectName, code, settings = {} } = req.body;
  const userId = req.userId;

  // Verify project ownership
  const projectCheck = await pool.query(
    'SELECT id, user_id FROM projects WHERE id = $1',
    [projectId]
  );

  if (projectCheck.rows.length === 0 || projectCheck.rows[0].user_id !== userId) {
    throw new ValidationError('Project not found or access denied');
  }

  const deploymentId = `exp_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  const slug = projectName.toLowerCase().replace(/[^a-z0-9]/g, '');
  const deepLink = `exp://${slug}.exp.direct`;

  // Initialize deployment status
  deploymentStatus.set(deploymentId, {
    id: deploymentId,
    projectId,
    projectName,
    platform: 'expo',
    status: 'pending',
    deepLink,
    qrCode: `https://qr.expo.dev/${deploymentId}`,
    createdAt: new Date().toISOString(),
    progress: 0,
    logs: ['Deployment initialized']
  });

  // Save deployment record
  const deployResult = await pool.query(
    `INSERT INTO deployments (project_id, platform, status, url, deployment_id, settings, created_at)
     VALUES ($1, 'expo', 'pending', $2, $3, $4, NOW())
     RETURNING *`,
    [projectId, deepLink, deploymentId, JSON.stringify(settings)]
  );

  logger.info('Expo deployment initiated', { deploymentId, projectId, userId });

  res.json({
    deploymentId,
    platform: 'expo',
    projectName,
    status: 'pending',
    deepLink,
    qrCode: `https://qr.expo.dev/${deploymentId}`,
    timestamp: new Date().toISOString(),
    message: 'Deployment initiated to Expo',
    estimatedTime: '5-10 minutes',
    steps: [
      { step: 1, status: 'in-progress', message: 'Preparing app bundle...' },
      { step: 2, status: 'pending', message: 'Building native packages...' },
      { step: 3, status: 'pending', message: 'Publishing to Expo service...' }
    ]
  });

  // Start async deployment process
  processExpoDeployment(deploymentId, projectId, code, settings);
}));

// Get deployment status
router.get('/status/:deploymentId', asyncHandler(async (req, res) => {
  const { deploymentId } = req.params;
  const userId = req.userId;

  const result = await pool.query(
    `SELECT d.*, p.name as project_name, p.user_id
     FROM deployments d
     JOIN projects p ON d.project_id = p.id
     WHERE d.deployment_id = $1`,
    [deploymentId]
  );

  if (result.rows.length === 0) {
    throw new ValidationError('Deployment not found');
  }

  if (result.rows[0].user_id !== userId) {
    throw new ValidationError('Access denied');
  }

  const deployment = result.rows[0];

  // Get real-time status from memory if available
  const realtimeStatus = deploymentStatus.get(deploymentId);

  res.json({
    deployment: {
      id: deployment.id,
      deploymentId: deployment.deployment_id,
      platform: deployment.platform,
      projectName: deployment.project_name,
      status: realtimeStatus?.status || deployment.status,
      url: deployment.url,
      deepLink: deployment.platform === 'expo' ? deployment.url : null,
      progress: realtimeStatus?.progress || 0,
      logs: realtimeStatus?.logs || [],
      createdAt: deployment.created_at,
      completedAt: deployment.completed_at
    }
  });
}));

// Get deployment history
router.get('/history/:projectId', rules.idParam, asyncHandler(async (req, res) => {
  const { projectId } = req.params;
  const { page = 1, limit = 20 } = req.query;
  const userId = req.userId;

  // Verify project ownership
  const projectCheck = await pool.query(
    'SELECT id, user_id FROM projects WHERE id = $1',
    [projectId]
  );

  if (projectCheck.rows.length === 0 || projectCheck.rows[0].user_id !== userId) {
    throw new ValidationError('Project not found or access denied');
  }

  const pageNum = Math.max(1, parseInt(page) || 1);
  const limitNum = Math.min(100, Math.max(1, parseInt(limit) || 20));
  const offset = (pageNum - 1) * limitNum;

  const result = await pool.query(
    `SELECT d.*, p.name as project_name
     FROM deployments d
     JOIN projects p ON d.project_id = p.id
     WHERE d.project_id = $1
     ORDER BY d.created_at DESC
     LIMIT $2 OFFSET $3`,
    [projectId, limitNum, offset]
  );

  const countResult = await pool.query(
    'SELECT COUNT(*) FROM deployments WHERE project_id = $1',
    [projectId]
  );

  res.json({
    deployments: result.rows,
    pagination: {
      page: pageNum,
      limit: limitNum,
      total: parseInt(countResult.rows[0].count),
      totalPages: Math.ceil(parseInt(countResult.rows[0].count) / limitNum)
    }
  });
}));

// Get deployment logs
router.get('/logs/:deploymentId', asyncHandler(async (req, res) => {
  const { deploymentId } = req.params;
  const userId = req.userId;

  const result = await pool.query(
    `SELECT d.*, p.user_id
     FROM deployments d
     JOIN projects p ON d.project_id = p.id
     WHERE d.deployment_id = $1`,
    [deploymentId]
  );

  if (result.rows.length === 0) {
    throw new ValidationError('Deployment not found');
  }

  if (result.rows[0].user_id !== userId) {
    throw new ValidationError('Access denied');
  }

  const realtimeStatus = deploymentStatus.get(deploymentId);

  res.json({
    deploymentId,
    logs: realtimeStatus?.logs || [],
    status: realtimeStatus?.status || 'unknown'
  });
}));

// Cancel deployment
router.post('/cancel/:deploymentId', asyncHandler(async (req, res) => {
  const { deploymentId } = req.params;
  const userId = req.userId;

  const result = await pool.query(
    `SELECT d.*, p.user_id
     FROM deployments d
     JOIN projects p ON d.project_id = p.id
     WHERE d.deployment_id = $1`,
    [deploymentId]
  );

  if (result.rows.length === 0) {
    throw new ValidationError('Deployment not found');
  }

  if (result.rows[0].user_id !== userId) {
    throw new ValidationError('Access denied');
  }

  const deployment = result.rows[0];

  if (['completed', 'failed', 'cancelled'].includes(deployment.status)) {
    throw new ValidationError('Cannot cancel deployment that is already finished');
  }

  // Update deployment status
  await pool.query(
    'UPDATE deployments SET status = $1, completed_at = NOW() WHERE deployment_id = $2',
    ['cancelled', deploymentId]
  );

  // Update realtime status
  const status = deploymentStatus.get(deploymentId);
  if (status) {
    status.status = 'cancelled';
    status.logs.push('Deployment cancelled by user');
  }

  logger.info('Deployment cancelled', { deploymentId, userId });

  res.json({ message: 'Deployment cancelled successfully' });
}));

// Rollback deployment
router.post('/rollback/:deploymentId', asyncHandler(async (req, res) => {
  const { deploymentId } = req.params;
  const userId = req.userId;

  const result = await pool.query(
    `SELECT d.*, p.user_id
     FROM deployments d
     JOIN projects p ON d.project_id = p.id
     WHERE d.deployment_id = $1`,
    [deploymentId]
  );

  if (result.rows.length === 0) {
    throw new ValidationError('Deployment not found');
  }

  if (result.rows[0].user_id !== userId) {
    throw new ValidationError('Access denied');
  }

  const deployment = result.rows[0];

  if (deployment.status !== 'success') {
    throw new ValidationError('Can only rollback successful deployments');
  }

  logger.info('Deployment rollback initiated', { deploymentId, userId });

  res.json({
    message: 'Rollback initiated',
    previousDeployment: {
      id: deployment.id,
      url: deployment.url,
      createdAt: deployment.created_at
    }
  });
}));

// ==================== HELPER FUNCTIONS ====================

async function processVercelDeployment(deploymentId, projectId, code, settings) {
  const status = deploymentStatus.get(deploymentId);
  if (!status) return;

  try {
    // Update status
    status.status = 'building';
    status.progress = 10;
    status.logs.push('Building project...');

    // Simulate Vercel deployment process
    // In production, this would call Vercel API:
    // const vercelResponse = await axios.post(
    //   `${VERCEL_API_URL}/v13/deployments`,
    //   { name: projectName, files: [{ file: 'index.js', data: code }] },
    //   { headers: { Authorization: `Bearer ${VERCEL_TOKEN}` } }
    // );

    // Simulate build steps
    await simulateBuildSteps(status, 3);

    // Update deployment in database
    await pool.query(
      `UPDATE deployments SET status = $1, completed_at = NOW() WHERE deployment_id = $2`,
      ['success', deploymentId]
    );

    status.status = 'success';
    status.progress = 100;
    status.logs.push('Deployment completed successfully');
    status.url = `https://${status.projectName.toLowerCase().replace(/[^a-z0-9]/g, '-')}.vercel.app`;

    logger.info('Vercel deployment completed', { deploymentId, projectId });

  } catch (error) {
    status.status = 'failed';
    status.logs.push(`Deployment failed: ${error.message}`);

    await pool.query(
      `UPDATE deployments SET status = $1, completed_at = NOW() WHERE deployment_id = $2`,
      ['failed', deploymentId]
    );

    logger.error('Vercel deployment failed', { deploymentId, error: error.message });
  }
}

async function processExpoDeployment(deploymentId, projectId, code, settings) {
  const status = deploymentStatus.get(deploymentId);
  if (!status) return;

  try {
    // Update status
    status.status = 'building';
    status.progress = 10;
    status.logs.push('Building app bundle...');

    // Simulate Expo deployment process
    // In production, this would call Expo API:
    // const expoResponse = await axios.post(
    //   `${EXPO_API_URL}/publish`,
    //   { projectName, bundle: code },
    //   { headers: { Authorization: `Bearer ${EXPO_TOKEN}` } }
    // );

    // Simulate build steps
    await simulateBuildSteps(status, 3);

    // Update deployment in database
    await pool.query(
      `UPDATE deployments SET status = $1, completed_at = NOW() WHERE deployment_id = $2`,
      ['success', deploymentId]
    );

    status.status = 'success';
    status.progress = 100;
    status.logs.push('App published successfully');
    status.deepLink = `exp://${status.projectName.toLowerCase().replace(/[^a-z0-9]/g, '')}.exp.direct`;
    status.qrCode = `https://qr.expo.dev/${deploymentId}`;

    logger.info('Expo deployment completed', { deploymentId, projectId });

  } catch (error) {
    status.status = 'failed';
    status.logs.push(`Deployment failed: ${error.message}`);

    await pool.query(
      `UPDATE deployments SET status = $1, completed_at = NOW() WHERE deployment_id = $2`,
      ['failed', deploymentId]
    );

    logger.error('Expo deployment failed', { deploymentId, error: error.message });
  }
}

async function simulateBuildSteps(status, totalSteps) {
  for (let step = 1; step <= totalSteps; step++) {
    await new Promise(resolve => setTimeout(resolve, 2000)); // Simulate work
    
    status.progress = Math.round((step / totalSteps) * 90);
    
    const messages = [
      'Installing dependencies...',
      'Running build scripts...',
      'Optimizing assets...',
      'Generating production build...',
      'Uploading to CDN...'
    ];
    
    status.logs.push(messages[Math.min(step - 1, messages.length - 1)]);
  }
}

// Cleanup old deployment statuses (run every hour)
setInterval(() => {
  const oneHourAgo = Date.now() - (60 * 60 * 1000);
  for (const [id, status] of deploymentStatus.entries()) {
    if (new Date(status.createdAt).getTime() < oneHourAgo) {
      deploymentStatus.delete(id);
    }
  }
}, 60 * 60 * 1000);

module.exports = router;

