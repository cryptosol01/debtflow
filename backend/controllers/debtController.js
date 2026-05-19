// ============================================
// DebtFlow — Debt Controller
// ============================================
const { query } = require('../config/database');
const { paginate, paginationMeta, sanitizeString } = require('../utils/helpers');
const logger = require('../utils/logger');

const AVATAR_COLORS = ['#6366f1', '#8b5cf6', '#ec4899', '#f43f5e', '#f97316', '#14b8a6', '#06b6d4', '#3b82f6'];
function pickColor(name) {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = name.charCodeAt(i) + ((h << 5) - h);
  return AVATAR_COLORS[Math.abs(h) % AVATAR_COLORS.length];
}

/**
 * GET /api/debts
 */
async function getDebts(req, res, next) {
  try {
    const userId = req.user.id;

    // Get all debts
    const debtsResult = await query(
      `SELECT d.id, d.type, d.amount, d.paid_amount, d.category, d.description,
              d.payment_method, d.due_date, d.status, d.created_at, d.updated_at,
              d.debtor_id, d.currency_code, d.currency_symbol
       FROM debts d WHERE d.user_id = $1 AND d.is_deleted = false ORDER BY d.created_at DESC`,
      [userId]
    );

    // Get all debtors
    const debtorsResult = await query(
      `SELECT id, name, avatar_color, trust_score, phone FROM debtors WHERE user_id = $1 AND is_deleted = false`,
      [userId]
    );

    const debtorsMap = {};
    debtorsResult.rows.forEach(p => { debtorsMap[p.id] = p; });

    let debts = debtsResult.rows.map(row => {
      const person = debtorsMap[row.debtor_id] || { name: 'Unknown', avatar_color: '#6366f1', trust_score: 0 };
      return {
        id: row.id, personId: row.debtor_id, type: row.type,
        amount: parseFloat(row.amount), paidAmount: parseFloat(row.paid_amount),
        category: row.category, description: row.description,
        method: row.payment_method, dueDate: row.due_date,
        status: row.status, createdAt: row.created_at, updatedAt: row.updated_at,
        currencyCode: row.currency_code || 'INR', currencySymbol: row.currency_symbol || '₹',
        person: {
          id: row.debtor_id, name: person.name, color: person.avatar_color,
          trustScore: person.trust_score, phone: person.phone,
        },
      };
    });

    // Apply filters in JS
    if (req.query.type && ['lent', 'borrowed'].includes(req.query.type)) {
      debts = debts.filter(d => d.type === req.query.type);
    }
    if (req.query.status && ['pending', 'partial', 'overdue', 'paid'].includes(req.query.status)) {
      debts = debts.filter(d => d.status === req.query.status);
    }
    if (req.query.category) {
      debts = debts.filter(d => d.category === req.query.category);
    }
    if (req.query.search) {
      const s = req.query.search.toLowerCase();
      debts = debts.filter(d =>
        d.person.name.toLowerCase().includes(s) ||
        (d.description && d.description.toLowerCase().includes(s))
      );
    }

    // Pagination
    const { page, limit } = paginate(req.query.page, req.query.limit);
    const totalCount = debts.length;
    debts = debts.slice((page - 1) * limit, page * limit);

    res.json({
      success: true,
      data: debts,
      pagination: paginationMeta(totalCount, page, limit),
    });
  } catch (err) { next(err); }
}

/**
 * GET /api/debts/:id
 */
async function getDebt(req, res, next) {
  try {
    const result = await query(
      `SELECT * FROM debts WHERE id = $1 AND user_id = $2 AND is_deleted = false`,
      [req.params.id, req.user.id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Debt not found.' });
    }

    const row = result.rows[0];

    const debtorResult = await query('SELECT * FROM debtors WHERE id = $1', [row.debtor_id]);
    const person = debtorResult.rows[0] || {};

    const payments = await query(
      `SELECT id, amount, payment_method, note, payment_date, created_at
       FROM payments WHERE debt_id = $1 AND user_id = $2 ORDER BY payment_date DESC`,
      [req.params.id, req.user.id]
    );

    res.json({
      success: true,
      data: {
        id: row.id, personId: row.debtor_id, type: row.type,
        amount: parseFloat(row.amount), paidAmount: parseFloat(row.paid_amount),
        category: row.category, description: row.description,
        method: row.payment_method, dueDate: row.due_date,
        status: row.status, createdAt: row.created_at,
        person: {
          id: person.id, name: person.name, color: person.avatar_color,
          trustScore: person.trust_score, phone: person.phone,
          email: person.email, notes: person.notes,
        },
        payments: payments.rows.map(p => ({
          id: p.id, amount: parseFloat(p.amount), method: p.payment_method,
          note: p.note, date: p.payment_date, createdAt: p.created_at,
        })),
      },
    });
  } catch (err) { next(err); }
}

/**
 * POST /api/debts
 */
async function createDebt(req, res, next) {
  try {
    const userId = req.user.id;
    const { debtorName, type, amount, dueDate, category, paymentMethod, description, currencyCode, currencySymbol } = req.body;

    // Find or create debtor
    let debtor;
    const existingDebtor = await query(
      'SELECT * FROM debtors WHERE user_id = $1 AND LOWER(name) = LOWER($2) AND is_deleted = false',
      [userId, debtorName]
    );

    if (existingDebtor.rows.length > 0) {
      debtor = existingDebtor.rows[0];
    } else {
      const color = pickColor(debtorName);
      const newDebtor = await query(
        `INSERT INTO debtors (user_id, name, avatar_color) VALUES ($1, $2, $3) RETURNING *`,
        [userId, debtorName, color]
      );
      debtor = newDebtor.rows[0];
    }

    // Create debt
    const debtResult = await query(
      `INSERT INTO debts (user_id, debtor_id, type, amount, category, description, payment_method, due_date, status, currency_code, currency_symbol)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'pending', $9, $10) RETURNING *`,
      [userId, debtor.id, type, amount, category, description || category, paymentMethod, dueDate, currencyCode || 'INR', currencySymbol || '₹']
    );

    const debt = debtResult.rows[0];

    // Log activity (ignore errors)
    try {
      await query(
        `INSERT INTO activity_logs (user_id, activity, entity_type, entity_id, metadata)
         VALUES ($1, 'debt_created', 'debt', $2, $3)`,
        [userId, debt.id, JSON.stringify({ type, amount, person: debtorName })]
      );
    } catch (e) { /* ignore */ }

    logger.info('Debt created', { userId, debtId: debt.id });

    res.status(201).json({
      success: true,
      message: 'Debt entry added successfully!',
      data: {
        id: debt.id, personId: debtor.id, type: debt.type,
        amount: parseFloat(debt.amount), paidAmount: 0,
        category: debt.category, description: debt.description,
        method: debt.payment_method, dueDate: debt.due_date,
        status: debt.status, createdAt: debt.created_at,
        currencyCode: debt.currency_code || 'INR', currencySymbol: debt.currency_symbol || '₹',
        person: {
          id: debtor.id, name: debtor.name, color: debtor.avatar_color,
          trustScore: debtor.trust_score,
        },
      },
    });
  } catch (err) { next(err); }
}

/**
 * PUT /api/debts/:id
 */
async function updateDebt(req, res, next) {
  try {
    const userId = req.user.id;
    const debtId = req.params.id;

    const existing = await query(
      'SELECT * FROM debts WHERE id = $1 AND user_id = $2 AND is_deleted = false',
      [debtId, userId]
    );
    if (existing.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Debt not found.' });
    }

    const { type, amount, dueDate, category, paymentMethod, description, currencyCode, currencySymbol } = req.body;
    const updates = [], values = [];
    let idx = 1;

    if (type && ['lent', 'borrowed'].includes(type)) { updates.push(`type = $${idx}`); values.push(type); idx++; }
    if (amount !== undefined && parseFloat(amount) > 0) { updates.push(`amount = $${idx}`); values.push(parseFloat(amount)); idx++; }
    if (dueDate) { updates.push(`due_date = $${idx}`); values.push(dueDate); idx++; }
    if (category) { updates.push(`category = $${idx}`); values.push(category); idx++; }
    if (paymentMethod) { updates.push(`payment_method = $${idx}`); values.push(paymentMethod); idx++; }
    if (description !== undefined) { updates.push(`description = $${idx}`); values.push(sanitizeString(description)); idx++; }
    if (currencyCode) { updates.push(`currency_code = $${idx}`); values.push(currencyCode); idx++; }
    if (currencySymbol) { updates.push(`currency_symbol = $${idx}`); values.push(currencySymbol); idx++; }

    if (updates.length === 0) {
      return res.status(400).json({ success: false, message: 'No valid fields to update.' });
    }

    values.push(debtId, userId);
    const result = await query(
      `UPDATE debts SET ${updates.join(', ')} WHERE id = $${idx} AND user_id = $${idx + 1} AND is_deleted = false RETURNING *`,
      values
    );

    res.json({ success: true, message: 'Debt updated.', data: result.rows[0] });
  } catch (err) { next(err); }
}

/**
 * DELETE /api/debts/:id
 */
async function deleteDebt(req, res, next) {
  try {
    const result = await query(
      `UPDATE debts SET is_deleted = true, deleted_at = NOW() WHERE id = $1 AND user_id = $2 AND is_deleted = false RETURNING id`,
      [req.params.id, req.user.id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Debt not found.' });
    }

    try {
      await query(
        `INSERT INTO activity_logs (user_id, activity, entity_type, entity_id) VALUES ($1, 'debt_deleted', 'debt', $2)`,
        [req.user.id, req.params.id]
      );
    } catch (e) { /* ignore */ }

    res.json({ success: true, message: 'Debt deleted successfully.' });
  } catch (err) { next(err); }
}

module.exports = { getDebts, getDebt, createDebt, updateDebt, deleteDebt };
