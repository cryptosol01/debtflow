// ============================================
// DebtFlow — Payment Controller
// ============================================
const { query } = require('../config/database');
const logger = require('../utils/logger');

async function recordPayment(req, res, next) {
  try {
    const userId = req.user.id;
    const debtId = req.params.debtId;
    const { amount, paymentMethod, note } = req.body;

    // Get the debt
    const debtResult = await query(
      'SELECT * FROM debts WHERE id = $1 AND user_id = $2 AND is_deleted = false',
      [debtId, userId]
    );

    if (debtResult.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Debt not found.' });
    }

    const debt = debtResult.rows[0];
    const remaining = parseFloat(debt.amount) - parseFloat(debt.paid_amount);

    if (remaining <= 0) {
      return res.status(400).json({ success: false, message: 'This debt is already fully paid.' });
    }

    const paymentAmount = Math.min(amount, remaining);
    const newPaidAmount = parseFloat(debt.paid_amount) + paymentAmount;

    let newStatus;
    if (newPaidAmount >= parseFloat(debt.amount)) newStatus = 'paid';
    else if (newPaidAmount > 0) newStatus = 'partial';
    else if (new Date(debt.due_date) < new Date()) newStatus = 'overdue';
    else newStatus = 'pending';

    // Update debt
    await query(
      'UPDATE debts SET paid_amount = $1, status = $2 WHERE id = $3',
      [newPaidAmount, newStatus, debtId]
    );

    // Insert payment
    const paymentResult = await query(
      `INSERT INTO payments (user_id, debt_id, debtor_id, amount, payment_method, note, payment_date)
       VALUES ($1, $2, $3, $4, $5, $6, CURRENT_DATE) RETURNING *`,
      [userId, debtId, debt.debtor_id, paymentAmount, paymentMethod, note || 'Payment recorded']
    );

    // Update trust score
    try {
      await query(
        'UPDATE debtors SET trust_score = LEAST(100, trust_score + 3) WHERE id = $1',
        [debt.debtor_id]
      );
    } catch (e) {
      // LEAST() might not be supported in pg-mem — fallback
      try {
        const debtorResult = await query('SELECT trust_score FROM debtors WHERE id = $1', [debt.debtor_id]);
        if (debtorResult.rows.length > 0) {
          const newScore = Math.min(100, debtorResult.rows[0].trust_score + 3);
          await query('UPDATE debtors SET trust_score = $1 WHERE id = $2', [newScore, debt.debtor_id]);
        }
      } catch (e2) { /* ignore */ }
    }

    // Log activity
    try {
      await query(
        `INSERT INTO activity_logs (user_id, activity, entity_type, entity_id, metadata)
         VALUES ($1, 'payment_recorded', 'payment', $2, $3)`,
        [userId, paymentResult.rows[0].id, JSON.stringify({ amount: paymentAmount, debtId })]
      );
    } catch (e) { /* ignore logging errors */ }

    res.status(201).json({
      success: true,
      message: newStatus === 'paid' ? 'Debt fully settled!' : 'Payment recorded!',
      data: {
        payment: { id: paymentResult.rows[0].id, amount: parseFloat(paymentResult.rows[0].amount), method: paymentResult.rows[0].payment_method, note: paymentResult.rows[0].note, date: paymentResult.rows[0].payment_date },
        debt: { id: debtId, paidAmount: newPaidAmount, remaining: parseFloat(debt.amount) - newPaidAmount, status: newStatus },
      },
    });
  } catch (err) {
    next(err);
  }
}

async function getPayments(req, res, next) {
  try {
    const result = await query(
      `SELECT p.id, p.amount, p.payment_method, p.note, p.payment_date, p.created_at
       FROM payments p
       WHERE p.debt_id = $1 AND p.user_id = $2 ORDER BY p.payment_date DESC`,
      [req.params.debtId, req.user.id]
    );
    res.json({
      success: true,
      data: result.rows.map(p => ({
        id: p.id, amount: parseFloat(p.amount), method: p.payment_method,
        note: p.note, date: p.payment_date, createdAt: p.created_at,
      })),
    });
  } catch (err) { next(err); }
}

async function getTransactions(req, res, next) {
  try {
    const userId = req.user.id;
    const { filter } = req.query;

    // Get payments
    const paymentsResult = await query(
      `SELECT p.id, p.amount, p.payment_method as method, p.note, p.payment_date as date,
              p.debt_id, p.debtor_id
       FROM payments p WHERE p.user_id = $1 ORDER BY p.payment_date DESC`,
      [userId]
    );

    // Get debts
    const debtsResult = await query(
      `SELECT d.id, d.amount, d.payment_method as method, d.description as note, d.created_at as date,
              d.debtor_id, d.type
       FROM debts d WHERE d.user_id = $1 AND d.is_deleted = false ORDER BY d.created_at DESC`,
      [userId]
    );

    // Get debtors
    const debtorsResult = await query(
      `SELECT id, name, avatar_color FROM debtors WHERE user_id = $1`,
      [userId]
    );

    const debtorsMap = {};
    debtorsResult.rows.forEach(d => { debtorsMap[d.id] = d; });

    const debtsMap = {};
    debtsResult.rows.forEach(d => { debtsMap[d.id] = d; });

    // Build transaction list
    let txns = [];

    // Payments as repayments
    paymentsResult.rows.forEach(p => {
      const debt = debtsMap[p.debt_id];
      const debtor = debtorsMap[p.debtor_id];
      if (!debt || !debtor) return;
      const isReceived = (debt.type === 'lent');
      txns.push({
        id: p.id, debtId: p.debt_id, personId: p.debtor_id,
        type: 'repayment', amount: parseFloat(p.amount), method: p.method,
        date: p.date, note: p.note, isReceived,
        person: { id: debtor.id, name: debtor.name, color: debtor.avatar_color },
      });
    });

    // Debts as new_debt entries
    debtsResult.rows.forEach(d => {
      const debtor = debtorsMap[d.debtor_id];
      if (!debtor) return;
      const isReceived = (d.type === 'borrowed');
      txns.push({
        id: d.id, debtId: d.id, personId: d.debtor_id,
        type: 'new_debt', amount: parseFloat(d.amount), method: d.method,
        date: d.date, note: d.note, isReceived,
        person: { id: debtor.id, name: debtor.name, color: debtor.avatar_color },
      });
    });

    // Sort by date desc
    txns.sort((a, b) => new Date(b.date) - new Date(a.date));

    // Apply filter
    if (filter === 'received') txns = txns.filter(t => t.isReceived);
    else if (filter === 'sent') txns = txns.filter(t => !t.isReceived);

    res.json({ success: true, data: txns.slice(0, 100) });
  } catch (err) { next(err); }
}

module.exports = { recordPayment, getPayments, getTransactions };
