// ============================================
// DebtFlow — Debtor (People) Controller
// ============================================
const { query } = require('../config/database');
const { sanitizeString } = require('../utils/helpers');

async function getDebtors(req, res, next) {
  try {
    // Get debtors
    const debtorsResult = await query(
      `SELECT id, name, phone, email, notes, avatar_color, trust_score, created_at
       FROM debtors WHERE user_id = $1 AND is_deleted = false ORDER BY name ASC`,
      [req.user.id]
    );

    // Get all debts for these debtors
    const debtsResult = await query(
      `SELECT debtor_id, type, amount, paid_amount, status
       FROM debts WHERE user_id = $1 AND is_deleted = false`,
      [req.user.id]
    );

    const debts = debtsResult.rows;

    const data = debtorsResult.rows.map(p => {
      const personDebts = debts.filter(d => d.debtor_id === p.id);
      const owesYou = personDebts
        .filter(d => d.type === 'lent' && d.status !== 'paid')
        .reduce((s, d) => s + parseFloat(d.amount) - parseFloat(d.paid_amount), 0);
      const youOwe = personDebts
        .filter(d => d.type === 'borrowed' && d.status !== 'paid')
        .reduce((s, d) => s + parseFloat(d.amount) - parseFloat(d.paid_amount), 0);

      return {
        id: p.id, name: p.name, phone: p.phone, email: p.email, notes: p.notes,
        color: p.avatar_color, trustScore: p.trust_score, createdAt: p.created_at,
        totalDebts: personDebts.length,
        activeDebts: personDebts.filter(d => d.status !== 'paid').length,
        owesYou, youOwe,
      };
    });

    res.json({ success: true, data });
  } catch (err) { next(err); }
}

async function updateDebtor(req, res, next) {
  try {
    const { name, phone, email, notes } = req.body;
    const updates = [], values = [];
    let idx = 1;
    if (name) { updates.push(`name = $${idx}`); values.push(sanitizeString(name)); idx++; }
    if (phone !== undefined) { updates.push(`phone = $${idx}`); values.push(sanitizeString(phone)); idx++; }
    if (email !== undefined) { updates.push(`email = $${idx}`); values.push(sanitizeString(email)); idx++; }
    if (notes !== undefined) { updates.push(`notes = $${idx}`); values.push(sanitizeString(notes)); idx++; }

    if (updates.length === 0) return res.status(400).json({ success: false, message: 'No fields to update.' });

    values.push(req.params.id, req.user.id);
    const result = await query(
      `UPDATE debtors SET ${updates.join(', ')} WHERE id = $${idx} AND user_id = $${idx + 1} AND is_deleted = false RETURNING *`,
      values
    );

    if (result.rows.length === 0) return res.status(404).json({ success: false, message: 'Person not found.' });

    try {
      await query(
        `INSERT INTO activity_logs (user_id, activity, entity_type, entity_id) VALUES ($1, 'debtor_updated', 'debtor', $2)`,
        [req.user.id, req.params.id]
      );
    } catch (e) { /* ignore logging errors */ }

    const p = result.rows[0];
    res.json({
      success: true, message: 'Person updated.',
      data: { id: p.id, name: p.name, phone: p.phone, email: p.email, notes: p.notes, color: p.avatar_color, trustScore: p.trust_score },
    });
  } catch (err) { next(err); }
}

module.exports = { getDebtors, updateDebtor };
