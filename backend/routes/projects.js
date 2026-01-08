const express = require('express');
const pool = require('../db');
const { logger } = require('../middleware/logger');
const { asyncHandler, NotFoundError, ValidationError } = require('../middleware/errorHandler');
const { validate, rules } = require('../middleware/validation');

const router = express.Router();

// Default pagination settings
const DEFAULT_PAGE = 1;
const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;

// Get all projects for user with pagination, search, and filtering
router.get('/', asyncHandler(async (req, res) => {
  const userId = req.userId;
  const { 
    page = DEFAULT_PAGE, 
    limit = DEFAULT_LIMIT, 
    search = '',
    status,
    sort = 'updated_at',
    order = 'desc'
  } = req.query;

  // Validate and sanitize pagination
  const pageNum = Math.max(1, parseInt(page) || DEFAULT_PAGE);
  const limitNum = Math.min(MAX_LIMIT, Math.max(1, parseInt(limit) || DEFAULT_LIMIT));
  const offset = (pageNum - 1) * limitNum;

  // Validate sort and order
  const allowedSortFields = ['name', 'created_at', 'updated_at', 'status'];
  const sortField = allowedSortFields.includes(sort) ? sort : 'updated_at';
  const sortOrder = order.toLowerCase() === 'asc' ? 'ASC' : 'DESC';

  // Build query
  let query = `
    SELECT p.*, 
           (SELECT COUNT(*) FROM code_versions WHERE project_id = p.id) as code_versions_count,
           (SELECT COUNT(*) FROM deployments WHERE project_id = p.id) as deployments_count
    FROM projects p
    WHERE p.user_id = $1 AND p.deleted_at IS NULL
  `;
  
  const params = [userId];
  let paramIndex = 2;

  // Add search filter
  if (search && search.trim()) {
    query += ` AND (
      p.name ILIKE $${paramIndex} OR 
      p.description ILIKE $${paramIndex} OR 
      p.prompt ILIKE $${paramIndex}
    )`;
    params.push(`%${search.trim()}%`);
    paramIndex++;
  }

  // Add status filter
  if (status) {
    query += ` AND p.status = $${paramIndex}`;
    params.push(status);
    paramIndex++;
  }

  // Get total count
  const countQuery = query.replace(/SELECT .* FROM/, 'SELECT COUNT(*) FROM');
  const countResult = await pool.query(countQuery, params);
  const total = parseInt(countResult.rows[0].count);

  // Add sorting and pagination
  query += ` ORDER BY p.${sortField} ${sortOrder} LIMIT $${paramIndex} OFFSET $${paramIndex + 1}`;
  params.push(limitNum, offset);

  const result = await pool.query(query, params);

  res.json({
    projects: result.rows,
    pagination: {
      page: pageNum,
      limit: limitNum,
      total,
      totalPages: Math.ceil(total / limitNum),
      hasMore: offset + result.rows.length < total
    }
  });
}));

// Get single project
router.get('/:id', rules.idParam, asyncHandler(async (req, res) => {
  const { id } = req.params;
  const userId = req.userId;

  const result = await pool.query(
    `SELECT p.*,
            (SELECT json_agg(json_build_object('id', cv.id, 'version', cv.version, 'created_at', cv.created_at))
             FROM code_versions cv WHERE cv.project_id = p.id ORDER BY cv.created_at DESC LIMIT 5) as recent_versions,
            (SELECT json_agg(d.*) FROM (
              SELECT id, platform, status, url, created_at FROM deployments 
              WHERE project_id = p.id ORDER BY created_at DESC LIMIT 3
            ) d) as recent_deployments
     FROM projects p
     WHERE p.id = $1 AND p.user_id = $2 AND p.deleted_at IS NULL`,
    [id, userId]
  );

  if (result.rows.length === 0) {
    throw new NotFoundError('Project');
  }

  res.json(result.rows[0]);
}));

// Create project
router.post('/', validate('createProject'), asyncHandler(async (req, res) => {
  const { name, description, prompt, tech_stack } = req.body;
  const userId = req.userId;

  const result = await pool.query(
    `INSERT INTO projects (user_id, name, description, prompt, tech_stack, status, created_at, updated_at)
     VALUES ($1, $2, $3, $4, $5, 'draft', NOW(), NOW())
     RETURNING *`,
    [userId, name, description || '', prompt || '', tech_stack || 'react,tailwind']
  );

  logger.info('Project created', { projectId: result.rows[0].id, userId });

  res.status(201).json(result.rows[0]);
}));

// Update project
router.put('/:id', rules.idParam, validate('updateProject'), asyncHandler(async (req, res) => {
  const { id } = req.params;
  const { name, description, prompt, tech_stack, status } = req.body;
  const userId = req.userId;

  const result = await pool.query(
    `UPDATE projects 
     SET name = COALESCE($1, name), 
         description = COALESCE($2, description), 
         prompt = COALESCE($3, prompt), 
         tech_stack = COALESCE($4, tech_stack), 
         status = COALESCE($5, status), 
         updated_at = NOW() 
     WHERE id = $6 AND user_id = $7 AND deleted_at IS NULL
     RETURNING *`,
    [name, description, prompt, tech_stack, status, id, userId]
  );

  if (result.rows.length === 0) {
    throw new NotFoundError('Project');
  }

  logger.info('Project updated', { projectId: id, userId });

  res.json(result.rows[0]);
}));

// Soft delete project
router.delete('/:id', rules.idParam, asyncHandler(async (req, res) => {
  const { id } = req.params;
  const userId = req.userId;

  const result = await pool.query(
    'UPDATE projects SET deleted_at = NOW(), status = $1 WHERE id = $2 AND user_id = $3 AND deleted_at IS NULL RETURNING id',
    ['archived', id, userId]
  );

  if (result.rows.length === 0) {
    throw new NotFoundError('Project');
  }

  logger.info('Project archived (soft deleted)', { projectId: id, userId });

  res.json({ message: 'Project archived successfully' });
}));

// Restore soft deleted project
router.post('/:id/restore', rules.idParam, asyncHandler(async (req, res) => {
  const { id } = req.params;
  const userId = req.userId;

  const result = await pool.query(
    `UPDATE projects SET deleted_at = NULL, status = 'draft', updated_at = NOW()
     WHERE id = $1 AND user_id = $2 AND deleted_at IS NOT NULL
     RETURNING *`,
    [id, userId]
  );

  if (result.rows.length === 0) {
    throw new NotFoundError('Project');
  }

  logger.info('Project restored', { projectId: id, userId });

  res.json(result.rows[0]);
}));

// Permanently delete project
router.delete('/:id/permanent', rules.idParam, asyncHandler(async (req, res) => {
  const { id } = req.params;
  const userId = req.userId;

  // First check if project exists and is already soft-deleted
  const check = await pool.query(
    'SELECT id FROM projects WHERE id = $1 AND user_id = $2 AND deleted_at IS NOT NULL',
    [id, userId]
  );

  if (check.rows.length === 0) {
    throw new NotFoundError('Project (must be archived first)');
  }

  // Delete related records first
  await pool.query('DELETE FROM code_versions WHERE project_id = $1', [id]);
  await pool.query('DELETE FROM deployments WHERE project_id = $1', [id]);
  await pool.query('DELETE FROM team_members WHERE project_id = $1', [id]);

  // Permanently delete project
  await pool.query('DELETE FROM projects WHERE id = $1 AND user_id = $2', [id, userId]);

  logger.info('Project permanently deleted', { projectId: id, userId });

  res.json({ message: 'Project permanently deleted' });
}));

// Bulk operations
router.post('/bulk', asyncHandler(async (req, res) => {
  const userId = req.userId;
  const { action, projectIds } = req.body;

  if (!Array.isArray(projectIds) || projectIds.length === 0) {
    throw new ValidationError('projectIds must be a non-empty array');
  }

  let result;

  switch (action) {
    case 'archive':
      result = await pool.query(
        `UPDATE projects SET deleted_at = NOW(), status = 'archived', updated_at = NOW()
         WHERE id = ANY($1) AND user_id = $2 AND deleted_at IS NULL
         RETURNING id`,
        [projectIds, userId]
      );
      logger.info('Projects archived', { count: result.rows.length, userId });
      break;

    case 'restore':
      result = await pool.query(
        `UPDATE projects SET deleted_at = NULL, status = 'draft', updated_at = NOW()
         WHERE id = ANY($1) AND user_id = $2 AND deleted_at IS NOT NULL
         RETURNING id`,
        [projectIds, userId]
      );
      logger.info('Projects restored', { count: result.rows.length, userId });
      break;

    case 'delete':
      // Soft delete
      result = await pool.query(
        `UPDATE projects SET deleted_at = NOW(), status = 'archived', updated_at = NOW()
         WHERE id = ANY($1) AND user_id = $2 AND deleted_at IS NULL
         RETURNING id`,
        [projectIds, userId]
      );
      logger.info('Projects deleted', { count: result.rows.length, userId });
      break;

    default:
      throw new ValidationError(`Unknown action: ${action}`);
  }

  res.json({
    message: `Successfully ${action === 'archive' ? 'archived' : action} ${result.rows.length} projects`,
    count: result.rows.length
  });
}));

// Get project stats
router.get('/stats/summary', asyncHandler(async (req, res) => {
  const userId = req.userId;

  const result = await pool.query(
    `SELECT 
       COUNT(*) as total_projects,
       COUNT(*) FILTER (WHERE status = 'draft') as draft_count,
       COUNT(*) FILTER (WHERE status = 'ready') as ready_count,
       COUNT(*) FILTER (WHERE status = 'deployed') as deployed_count,
       COUNT(*) FILTER (WHERE deleted_at IS NOT NULL) as archived_count,
       MAX(created_at) as last_created,
       MAX(updated_at) as last_updated
     FROM projects 
     WHERE user_id = $1`,
    [userId]
  );

  res.json(result.rows[0]);
}));

module.exports = router;
