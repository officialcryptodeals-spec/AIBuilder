const express = require('express');
const pool = require('../db');
const { logger } = require('../middleware/logger');
const { asyncHandler, ValidationError } = require('../middleware/errorHandler');
const { validate, rules } = require('../middleware/validation');

const router = express.Router();

// Supported languages for analysis
const SUPPORTED_LANGUAGES = [
  'javascript', 'typescript', 'jsx', 'tsx', 
  'python', 'java', 'go', 'rust', 
  'html', 'css', 'json', 'sql'
];

// Complexity metrics calculators
const calculateComplexity = (code) => {
  const lines = code.split('\n');
  let cyclomaticComplexity = 1;
  let linesOfCode = lines.filter(line => line.trim() && !line.trim().startsWith('//') && !line.trim().startsWith('/*')).length;
  
  // Count control flow statements
  const controlFlowPatterns = [
    /if\s*\(/g, /else\s*{?/g, /for\s*\(/g, /while\s*\(/g,
    /case\s+/g, /catch\s*\(/g, /\?\s*[^:]+:/g
  ];
  
  controlFlowPatterns.forEach(pattern => {
    const matches = code.match(pattern);
    if (matches) cyclomaticComplexity += matches.length;
  });
  
  return {
    cyclomaticComplexity,
    linesOfCode,
    commentLines: lines.filter(l => l.trim().startsWith('//') || l.trim().startsWith('/*')).length,
    blankLines: lines.filter(l => l.trim() === '').length
  };
};

// Slop Scanner - Analyze code for issues
router.post('/analyze', validate('analyzeCode'), asyncHandler(async (req, res) => {
  const { code, language = 'javascript' } = req.body;
  const userId = req.userId;

  const startTime = Date.now();
  const issues = analyzeCode(code, language);
  const complexity = calculateComplexity(code);

  // Save analysis result
  const analysisResult = {
    issues,
    summary: {
      total: issues.length,
      critical: issues.filter(i => i.severity === 'critical').length,
      warning: issues.filter(i => i.severity === 'warning').length,
      info: issues.filter(i => i.severity === 'info').length
    },
    complexity
  };

  logger.info('Code analyzed', { 
    userId, 
    language, 
    issuesCount: issues.length,
    duration: Date.now() - startTime 
  });

  res.json({
    ...analysisResult,
    language,
    analyzedAt: new Date().toISOString(),
    analysisTimeMs: Date.now() - startTime
  });
}));

// Get code history for project with pagination
router.get('/history/:projectId', rules.idParam, asyncHandler(async (req, res) => {
  const { projectId } = req.params;
  const { page = 1, limit = 20 } = req.query;
  const userId = req.userId;

  // Verify project ownership
  const projectCheck = await pool.query(
    'SELECT id FROM projects WHERE id = $1 AND user_id = $2',
    [projectId, userId]
  );

  if (projectCheck.rows.length === 0) {
    throw new ValidationError('Project not found or access denied');
  }

  const pageNum = Math.max(1, parseInt(page) || 1);
  const limitNum = Math.min(100, Math.max(1, parseInt(limit) || 20));
  const offset = (pageNum - 1) * limitNum;

  const result = await pool.query(
    `SELECT cv.*, p.name as project_name
     FROM code_versions cv
     JOIN projects p ON cv.project_id = p.id
     WHERE cv.project_id = $1
     ORDER BY cv.created_at DESC
     LIMIT $2 OFFSET $3`,
    [projectId, limitNum, offset]
  );

  const countResult = await pool.query(
    'SELECT COUNT(*) FROM code_versions WHERE project_id = $1',
    [projectId]
  );

  res.json({
    versions: result.rows,
    pagination: {
      page: pageNum,
      limit: limitNum,
      total: parseInt(countResult.rows[0].count),
      totalPages: Math.ceil(parseInt(countResult.rows[0].count) / limitNum)
    }
  });
}));

// Get specific code version
router.get('/version/:versionId', asyncHandler(async (req, res) => {
  const { versionId } = req.params;
  const userId = req.userId;

  const result = await pool.query(
    `SELECT cv.*, p.name as project_name, p.user_id
     FROM code_versions cv
     JOIN projects p ON cv.project_id = p.id
     WHERE cv.id = $1`,
    [versionId]
  );

  if (result.rows.length === 0) {
    throw new ValidationError('Code version not found');
  }

  if (result.rows[0].user_id !== userId) {
    throw new ValidationError('Access denied');
  }

  res.json(result.rows[0]);
}));

// Save code version
router.post('/save', validate('saveCode'), asyncHandler(async (req, res) => {
  const { projectId, code, language, version, message } = req.body;
  const userId = req.userId;

  // Verify project ownership
  const projectCheck = await pool.query(
    'SELECT id FROM projects WHERE id = $1 AND user_id = $2',
    [projectId, userId]
  );

  if (projectCheck.rows.length === 0) {
    throw new ValidationError('Project not found or access denied');
  }

  const result = await pool.query(
    `INSERT INTO code_versions (project_id, code, language, version, commit_message, created_at, updated_by)
     VALUES ($1, $2, $3, $4, $5, NOW(), $6)
     RETURNING *`,
    [projectId, code, language || 'javascript', version || '1.0.0', message || '', userId]
  );

  logger.info('Code version saved', { 
    versionId: result.rows[0].id, 
    projectId, 
    userId 
  });

  res.status(201).json(result.rows[0]);
}));

// Refactor code - AI-powered fixes
router.post('/refactor', asyncHandler(async (req, res) => {
  const { code, language = 'javascript', issues = [], autoApply = false } = req.body;
  const userId = req.userId;

  if (!code) {
    throw new ValidationError('Code is required');
  }

  const refactored = refactorCode(code, language, issues);
  const changes = generateDiff(code, refactored);
  const explanations = getRefactoringExplanations(issues);

  logger.info('Code refactored', { 
    userId, 
    issuesCount: issues.length,
    changesCount: changes.length 
  });

  res.json({
    original: code,
    refactored,
    language,
    changes,
    explanations,
    autoApplied: autoApply
  });
}));

// Compare two code versions
router.get('/compare/:versionId1/:versionId2', asyncHandler(async (req, res) => {
  const { versionId1, versionId2 } = req.params;
  const userId = req.userId;

  const [result1, result2] = await Promise.all([
    pool.query(
      `SELECT cv.*, p.name as project_name, p.user_id
       FROM code_versions cv
       JOIN projects p ON cv.project_id = p.id
       WHERE cv.id = $1`,
      [versionId1]
    ),
    pool.query(
      `SELECT cv.*, p.name as project_name, p.user_id
       FROM code_versions cv
       JOIN projects p ON cv.project_id = p.id
       WHERE cv.id = $1`,
      [versionId2]
    )
  ]);

  if (result1.rows.length === 0 || result2.rows.length === 0) {
    throw new ValidationError('One or both versions not found');
  }

  if (result1.rows[0].user_id !== userId || result2.rows[0].user_id !== userId) {
    throw new ValidationError('Access denied');
  }

  const v1 = result1.rows[0];
  const v2 = result2.rows[0];

  res.json({
    version1: {
      id: v1.id,
      version: v1.version,
      createdAt: v1.created_at,
      projectName: v1.project_name
    },
    version2: {
      id: v2.id,
      version: v2.version,
      createdAt: v2.created_at,
      projectName: v2.project_name
    },
    diff: generateDiff(v1.code, v2.code)
  });
}));

// Get code metrics for a project
router.get('/metrics/:projectId', rules.idParam, asyncHandler(async (req, res) => {
  const { projectId } = req.params;
  const userId = req.userId;

  // Verify project ownership
  const projectCheck = await pool.query(
    'SELECT id, user_id FROM projects WHERE id = $1',
    [projectId]
  );

  if (projectCheck.rows.length === 0 || projectCheck.rows[0].user_id !== userId) {
    throw new ValidationError('Project not found or access denied');
  }

  const latestVersion = await pool.query(
    'SELECT code, language FROM code_versions WHERE project_id = $1 ORDER BY created_at DESC LIMIT 1',
    [projectId]
  );

  if (latestVersion.rows.length === 0) {
    return res.json({
      metrics: null,
      message: 'No code versions found'
    });
  }

  const latest = latestVersion.rows[0];
  const complexity = calculateComplexity(latest.code);

  // Get historical metrics
  const history = await pool.query(
    `SELECT created_at, version FROM code_versions 
     WHERE project_id = $1 ORDER BY created_at DESC LIMIT 10`,
    [projectId]
  );

  res.json({
    projectId,
    currentLanguage: latest.language,
    metrics: complexity,
    history: history.rows,
    analyzedAt: new Date().toISOString()
  });
}));

// ==================== HELPER FUNCTIONS ====================

function analyzeCode(code, language) {
  const issues = [];
  const lines = code.split('\n');

  // Language-specific analysis
  if (['javascript', 'typescript', 'jsx', 'tsx'].includes(language)) {
    analyzeJavaScript(code, lines, issues);
  } else if (language === 'python') {
    analyzePython(code, lines, issues);
  } else if (language === 'java') {
    analyzeJava(code, lines, issues);
  } else if (language === 'sql') {
    analyzeSQL(code, lines, issues);
  }

  // General checks for all languages
  analyzeGeneral(code, lines, issues);

  return issues;
}

function analyzeJavaScript(code, lines, issues) {
  const lineNumbers = [];
  lines.forEach((line, idx) => {
    if (line.includes('console.log')) {
      lineNumbers.push({ line: idx + 1, code: line.trim() });
    }
  });
  
  if (lineNumbers.length > 0) {
    issues.push({
      rule: 'no-console',
      severity: 'warning',
      message: 'Remove console.log statements in production code',
      lineNumbers,
      suggestion: 'Use proper logging library instead',
      autoFixable: true
    });
  }

  // Check for var usage
  if (/\bvar\s+/.test(code)) {
    const varLines = [];
    lines.forEach((line, idx) => {
      if (/\bvar\s+/.test(line)) {
        varLines.push({ line: idx + 1, code: line.trim() });
      }
    });
    issues.push({
      rule: 'no-var',
      severity: 'warning',
      message: 'Use const or let instead of var',
      lineNumbers: varLines,
      suggestion: 'Replace var with const/let for block scoping',
      autoFixable: true
    });
  }

  // Check for missing error handling
  if (code.includes('fetch(') && !code.includes('.catch') && !code.includes('try') && !code.includes('await')) {
    issues.push({
      rule: 'promise-error-handling',
      severity: 'critical',
      message: 'Missing error handling for async operations',
      suggestion: 'Add try/catch or .catch() for error handling'
    });
  }

  // Check for hardcoded secrets
  const secretPatterns = [
    /password\s*=\s*['"][^'"]+['"]/i,
    /api[_-]?key\s*=\s*['"][^'"]+['"]/i,
    /secret\s*=\s*['"][^'"]+['"]/i,
    /token\s*=\s*['"][^'"]+['"]/i
  ];

  secretPatterns.forEach(pattern => {
    if (pattern.test(code)) {
      issues.push({
        rule: 'hardcoded-secrets',
        severity: 'critical',
        message: 'Hardcoded credentials or API keys detected',
        suggestion: 'Use environment variables to store sensitive data'
      });
    }
  });

  // Check for eval usage
  if (/\beval\s*\(/.test(code)) {
    issues.push({
      rule: 'no-eval',
      severity: 'critical',
      message: 'Avoid using eval() - security risk',
      suggestion: 'Use safer alternatives like JSON.parse()'
    });
  }

  // Check for innerHTML usage (XSS risk)
  if (/innerHTML\s*=/.test(code)) {
    issues.push({
      rule: 'no-innerhtml',
      severity: 'warning',
      message: 'innerHTML can lead to XSS vulnerabilities',
      suggestion: 'Use textContent or createTextNode instead'
    });
  }

  // Check for React.memo potential
  if ((code.includes('function') || code.includes('const')) && 
      code.includes('props') && 
      !code.includes('memo') &&
      (code.includes('export default') || code.includes('export const'))) {
    issues.push({
      rule: 'react-memo',
      severity: 'info',
      message: 'Consider memoizing component for performance',
      suggestion: 'Wrap component with React.memo()'
    });
  }

  // Check for == instead of ===
  const looseComparison = code.match(/[^=!]==[^=]/g);
  if (looseComparison) {
    issues.push({
      rule: 'eqeqeq',
      severity: 'warning',
      message: 'Use === instead of == for strict equality',
      suggestion: 'Replace loose comparison with strict equality'
    });
  }
}

function analyzePython(code, lines, issues) {
  // Check for print statements (Python 3 print function)
  const printStatements = lines.filter(l => l.trim().startsWith('print('));
  if (printStatements.length > 0) {
    issues.push({
      rule: 'no-print',
      severity: 'warning',
      message: 'Remove print statements in production code',
      suggestion: 'Use logging module instead'
    });
  }

  // Check for except without specific exception
  const bareExcept = lines.some(l => l.includes('except:'));
  if (bareExcept) {
    issues.push({
      rule: 'no-bare-except',
      severity: 'warning',
      message: 'Avoid bare except clauses',
      suggestion: 'Catch specific exceptions'
    });
  }

  // Check for mutable default arguments
  if (/\[\s*\]|\{\s*\}/.test(code.match(/def\s+\w+\([^)]*\):/)?.input || '')) {
    issues.push({
      rule: 'no-mutable-defaults',
      severity: 'warning',
      message: 'Mutable default arguments can cause unexpected behavior',
      suggestion: 'Use None as default and initialize inside function'
    });
  }
}

function analyzeJava(code, lines, issues) {
  // Check for System.out.println
  if (code.includes('System.out.println')) {
    issues.push({
      rule: 'no-sout',
      severity: 'warning',
      message: 'Remove System.out.println statements',
      suggestion: 'Use logging framework instead'
    });
  }

  // Check for empty catch blocks
  const emptyCatch = code.match(/catch\s*\([^)]+\)\s*\{\s*\}/);
  if (emptyCatch) {
    issues.push({
      rule: 'no-empty-catch',
      severity: 'warning',
      message: 'Empty catch blocks hide errors',
      suggestion: 'Log or handle the exception'
    });
  }
}

function analyzeSQL(code, lines, issues) {
  // Check for SQL injection risks
  if (code.match(/SELECT\s+.*\+/) || code.match(/FROM\s+.*\+/)) {
    issues.push({
      rule: 'sql-injection',
      severity: 'critical',
      message: 'Potential SQL injection vulnerability',
      suggestion: 'Use parameterized queries or prepared statements'
    });
  }

  // Check for SELECT *
  if (code.includes('SELECT *')) {
    issues.push({
      rule: 'no-select-star',
      severity: 'info',
      message: 'Avoid SELECT * for better performance and security',
      suggestion: 'Specify required columns explicitly'
    });
  }
}

function analyzeGeneral(code, lines, issues) {
  // Check for very long lines
  const longLines = lines
    .map((line, idx) => ({ line: idx + 1, content: line }))
    .filter(l => l.content.length > 120);

  if (longLines.length > 0) {
    issues.push({
      rule: 'max-line-length',
      severity: 'info',
      message: `Found ${longLines.length} lines exceeding 120 characters`,
      lineNumbers: longLines.slice(0, 10),
      suggestion: 'Break long lines for better readability'
    });
  }

  // Check for TODO comments
  const todos = lines
    .map((line, idx) => ({ line: idx + 1, content: line }))
    .filter(l => /TODO|FIXME|HACK|XXX/i.test(l.content));

  if (todos.length > 0) {
    issues.push({
      rule: 'no-todos',
      severity: 'info',
      message: `Found ${todos.length} TODO/FIXME comments`,
      lineNumbers: todos.slice(0, 10),
      suggestion: 'Address TODO items or create issues for tracking'
    });
  }
}

function refactorCode(code, language, issues) {
  let refactored = code;

  issues.forEach(issue => {
    if (!issue.autoFixable) return;

    switch (issue.rule) {
      case 'no-console':
        refactored = refactored.replace(/console\.log\([^)]*\);?/g, '// Logging removed');
        break;
      case 'no-var':
        refactored = refactored.replace(/\bvar\s+/g, 'const ');
        break;
      case 'eqeqeq':
        refactored = refactored.replace(/([^=!]==[^=])/g, '$1=');
        break;
    }
  });

  return refactored;
}

function generateDiff(original, refactored) {
  const originalLines = original.split('\n');
  const refactoredLines = refactored.split('\n');
  const changes = [];

  for (let i = 0; i < Math.max(originalLines.length, refactoredLines.length); i++) {
    if (originalLines[i] !== refactoredLines[i]) {
      changes.push({
        lineNumber: i + 1,
        original: originalLines[i] || '',
        refactored: refactoredLines[i] || '',
        type: !refactoredLines[i] ? 'removal' : !originalLines[i] ? 'addition' : 'modification'
      });
    }
  }

  return changes;
}

function getRefactoringExplanations(issues) {
  const explanations = {};
  const allRules = new Set(issues.map(i => i.rule));

  allRules.forEach(rule => {
    explanations[rule] = {
      rule,
      message: issues.find(i => i.rule === rule)?.message || '',
      why: getExplanation(rule),
      suggestion: issues.find(i => i.rule === rule)?.suggestion || ''
    };
  });

  return explanations;
}

function getExplanation(rule) {
  const explanations = {
    'no-console': 'Console logs can expose sensitive information and slow down production apps. Use proper logging services instead.',
    'no-var': 'var has function scope and is prone to hoisting bugs. const/let have block scope and are safer choices.',
    'promise-error-handling': 'Unhandled promise rejections crash applications. Always handle errors with .catch() or try/catch.',
    'sql-injection': 'String concatenation in SQL queries is vulnerable to injection attacks. Use parameterized queries.',
    'hardcoded-secrets': 'Hardcoded credentials in source code expose them to anyone with repository access. Use environment variables.',
    'input-validation': 'Unvalidated user input can lead to security vulnerabilities and unexpected behavior. Always validate inputs.',
    'performance-optimization': 'Memoizing components prevents unnecessary re-renders, improving performance in large applications.',
    'no-eval': 'eval() can execute arbitrary code and is a major security risk. Avoid it entirely.',
    'no-innerhtml': 'innerHTML can execute scripts and lead to XSS attacks. Use textContent for text data.',
    'react-memo': 'Memoizing pure components prevents unnecessary re-renders, improving performance.',
    'no-print': 'Print statements should be replaced with proper logging in production.',
    'no-bare-except': 'Catching all exceptions hides bugs. Catch specific exceptions instead.',
    'no-mutable-defaults': 'Mutable default arguments share state across function calls. Use None and initialize inside.',
    'no-sout': 'System.out.println should be replaced with a logging framework.',
    'no-empty-catch': 'Empty catch blocks silently ignore exceptions, making debugging difficult.',
    'max-line-length': 'Lines longer than 120 characters are hard to read and maintain.',
    'no-todos': 'TODO comments should be tracked in issue systems, not left in code.',
    'no-select-star': 'SELECT * returns unnecessary columns and can break when table schema changes.',
    'eqeqeq': 'Loose equality (==) performs type coercion and can lead to unexpected behavior. Use strict equality (===).'
  };

  return explanations[rule] || 'Security and performance best practice';
}

module.exports = router;

