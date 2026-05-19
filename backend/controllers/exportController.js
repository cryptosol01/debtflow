// ============================================
// DebtFlow — Export Controller
// ============================================
const { query } = require('../config/database');

async function exportJSON(req, res, next) {
  try {
    const userId = req.user.id;
    const [debtsR, debtorsR, paymentsR] = await Promise.all([
      query('SELECT * FROM debts WHERE user_id = $1 AND is_deleted = false ORDER BY created_at DESC', [userId]),
      query('SELECT * FROM debtors WHERE user_id = $1 AND is_deleted = false ORDER BY name', [userId]),
      query('SELECT * FROM payments WHERE user_id = $1 ORDER BY payment_date DESC', [userId]),
    ]);

    const exportData = {
      exportedAt: new Date().toISOString(),
      debtors: debtorsR.rows,
      debts: debtsR.rows,
      payments: paymentsR.rows,
    };

    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', 'attachment; filename=debtflow_backup.json');
    res.json(exportData);
  } catch (err) { next(err); }
}

async function exportCSV(req, res, next) {
  try {
    const userId = req.user.id;
    const result = await query(
      `SELECT d.type, d.amount, d.paid_amount, d.category, d.description, d.payment_method,
              d.due_date, d.status, d.created_at, p.name as person_name, p.phone as person_phone
       FROM debts d JOIN debtors p ON d.debtor_id = p.id
       WHERE d.user_id = $1 AND d.is_deleted = false ORDER BY d.created_at DESC`,
      [userId]
    );

    const headers = ['Person', 'Phone', 'Type', 'Amount', 'Paid', 'Remaining', 'Category', 'Description', 'Method', 'Due Date', 'Status', 'Created'];
    const rows = result.rows.map(r => [
      r.person_name, r.person_phone || '', r.type, r.amount, r.paid_amount,
      parseFloat(r.amount) - parseFloat(r.paid_amount), r.category, r.description || '',
      r.payment_method, r.due_date, r.status, r.created_at
    ].map(v => `"${String(v).replace(/"/g, '""')}"`).join(','));

    const csv = [headers.join(','), ...rows].join('\n');

    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', 'attachment; filename=debtflow_export.csv');
    res.send(csv);
  } catch (err) { next(err); }
}

async function clearUserData(req, res, next) {
  try {
    const userId = req.user.id;
    await query('DELETE FROM payments WHERE user_id = $1', [userId]);
    await query('DELETE FROM debts WHERE user_id = $1', [userId]);
    await query('DELETE FROM debtors WHERE user_id = $1', [userId]);
    await query('DELETE FROM activity_logs WHERE user_id = $1', [userId]);
    await query('DELETE FROM audit_history WHERE user_id = $1', [userId]);

    await query(
      `INSERT INTO activity_logs (user_id, activity) VALUES ($1, 'data_cleared')`,
      [userId]
    );

    res.json({ success: true, message: 'All data has been cleared.' });
  } catch (err) { next(err); }
}

module.exports = { exportJSON, exportCSV, clearUserData };
