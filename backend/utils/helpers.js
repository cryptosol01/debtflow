// ============================================
// DebtFlow — Utility Helpers
// ============================================
const crypto = require('crypto');

/**
 * Generate a cryptographically secure random token
 */
function generateToken(bytes = 32) {
  return crypto.randomBytes(bytes).toString('hex');
}

/**
 * Calculate pagination offset
 */
function paginate(page = 1, limit = 20) {
  const p = Math.max(1, parseInt(page) || 1);
  const l = Math.min(100, Math.max(1, parseInt(limit) || 20));
  return { limit: l, offset: (p - 1) * l, page: p };
}

/**
 * Build pagination metadata for responses
 */
function paginationMeta(totalCount, page, limit) {
  const totalPages = Math.ceil(totalCount / limit);
  return {
    currentPage: page,
    totalPages,
    totalCount,
    hasNextPage: page < totalPages,
    hasPrevPage: page > 1,
  };
}

/**
 * Sanitize string input — remove dangerous characters
 */
function sanitizeString(str) {
  if (typeof str !== 'string') return '';
  return str.trim().replace(/[<>]/g, '');
}

/**
 * Build a safe ORDER BY clause from allowed fields
 */
function buildOrderClause(sortBy, sortOrder, allowedFields) {
  const field = allowedFields.includes(sortBy) ? sortBy : allowedFields[0];
  const order = sortOrder?.toUpperCase() === 'ASC' ? 'ASC' : 'DESC';
  return `${field} ${order}`;
}

module.exports = { generateToken, paginate, paginationMeta, sanitizeString, buildOrderClause };
