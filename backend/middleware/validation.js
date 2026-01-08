const { validationResult, body, param, query } = require('express-validator');
const Joi = require('joi');

// Validation error handler
const handleValidationErrors = (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({
      error: 'Validation failed',
      details: errors.array().map(err => ({
        field: err.path,
        message: err.msg,
        value: err.value
      })),
      timestamp: new Date().toISOString()
    });
  }
  next();
};

// Joi schemas for validation
const schemas = {
  // Auth schemas
  signup: Joi.object({
    email: Joi.string().email().required(),
    name: Joi.string().min(2).max(100).required(),
    password: Joi.string()
      .min(8)
      .max(128)
      .pattern(new RegExp('^(?=.*[a-z])(?=.*[A-Z])(?=.*\\d)'))
      .required()
      .messages({
        'string.pattern.base': 'Password must contain at least one uppercase letter, one lowercase letter, and one number'
      })
  }),
  
  signin: Joi.object({
    email: Joi.string().email().required(),
    password: Joi.string().required()
  }),
  
  // Project schemas
  createProject: Joi.object({
    name: Joi.string().min(1).max(255).required(),
    description: Joi.string().max(2000).allow(''),
    prompt: Joi.string().max(10000).allow(''),
    tech_stack: Joi.string().max(255).allow('')
  }),
  
  updateProject: Joi.object({
    name: Joi.string().min(1).max(255),
    description: Joi.string().max(2000).allow(''),
    prompt: Joi.string().max(10000).allow(''),
    tech_stack: Joi.string().max(255).allow(''),
    status: Joi.string().valid('draft', 'generating', 'ready', 'deploying', 'deployed', 'archived')
  }),
  
  // Code analysis schemas
  analyzeCode: Joi.object({
    code: Joi.string().required(),
    language: Joi.string().valid('javascript', 'typescript', 'jsx', 'tsx', 'python', 'html', 'css', 'json').default('javascript')
  }),
  
  saveCode: Joi.object({
    projectId: Joi.string().uuid().required(),
    code: Joi.string().required(),
    language: Joi.string().default('javascript'),
    version: Joi.string()
  }),
  
  // Deployment schemas
  deployVercel: Joi.object({
    projectId: Joi.string().uuid().required(),
    projectName: Joi.string().min(1).max(63).pattern(/^[a-z0-9-]+$/).required(),
    code: Joi.string().required()
  }),
  
  deployExpo: Joi.object({
    projectId: Joi.string().uuid().required(),
    projectName: Joi.string().min(1).max(50).pattern(/^[a-zA-Z0-9]+$/).required(),
    code: Joi.string().required()
  })
};

// Validation middleware factories
const validate = (schemaName) => {
  return async (req, res, next) => {
    const schema = schemas[schemaName];
    if (!schema) {
      return next(new Error(`Validation schema '${schemaName}' not found`));
    }
    
    try {
      await schema.validateAsync(req.body, { abortEarly: false });
      next();
    } catch (error) {
      const details = error.details.map(detail => ({
        field: detail.path.join('.'),
        message: detail.message
      }));
      
      return res.status(400).json({
        error: 'Validation failed',
        details,
        timestamp: new Date().toISOString()
      });
    }
  };
};

// Common validation rules
const rules = {
  // Auth validations
  signup: [
    body('email').isEmail().normalizeEmail().withMessage('Valid email is required'),
    body('name').trim().isLength({ min: 2, max: 100 }).withMessage('Name must be 2-100 characters'),
    body('password')
      .isLength({ min: 8, max: 128 })
      .matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)/)
      .withMessage('Password must be 8+ chars with uppercase, lowercase, and number'),
    handleValidationErrors
  ],
  
  signin: [
    body('email').isEmail().normalizeEmail().withMessage('Valid email is required'),
    body('password').notEmpty().withMessage('Password is required'),
    handleValidationErrors
  ],
  
  // Project validations
  createProject: [
    body('name').trim().notEmpty().withMessage('Project name is required'),
    body('description').optional().trim(),
    body('prompt').optional().trim(),
    body('tech_stack').optional().trim(),
    handleValidationErrors
  ],
  
  updateProject: [
    body('name').optional().trim().notEmpty(),
    body('description').optional().trim(),
    body('prompt').optional().trim(),
    body('tech_stack').optional().trim(),
    body('status').optional().isIn(['draft', 'generating', 'ready', 'deploying', 'deployed', 'archived']),
    handleValidationErrors
  ],
  
  // Pagination validation
  pagination: [
    query('page').optional().isInt({ min: 1 }).toInt().withMessage('Page must be a positive integer'),
    query('limit').optional().isInt({ min: 1, max: 100 }).toInt().withMessage('Limit must be 1-100'),
    query('sort').optional().isString(),
    query('order').optional().isIn(['asc', 'desc']),
    handleValidationErrors
  ],
  
  // ID parameter validation
  idParam: [
    param('id').isUUID().withMessage('Invalid project ID format'),
    handleValidationErrors
  ]
};

module.exports = {
  validate,
  rules,
  handleValidationErrors,
  schemas
};

