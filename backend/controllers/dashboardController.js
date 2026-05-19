// ============================================
// DebtFlow — Dashboard Controller
// ============================================
const { query } = require('../config/database');

async function getDashboard(req, res, next) {
  try {
    const userId = req.user.id;

    // Update overdue statuses first
    try {
      await query(
        `UPDATE debts SET status = 'overdue' WHERE user_id = $1 AND is_deleted = false AND status = 'pending' AND due_date < CURRENT_DATE AND paid_amount < amount`,
        [userId]
      );
    } catch (e) {
      // Ignore if update fails in pg-mem
    }

    // Get all debts for this user and calculate stats in JS
    const debtsResult = await query(
      `SELECT type, amount, paid_amount, status FROM debts WHERE user_id = $1 AND is_deleted = false`,
      [userId]
    );

    const debts = debtsResult.rows;
    let totalLent = 0, totalBorrowed = 0, totalPending = 0;
    let overdueCount = 0, activeCount = 0, settledCount = 0;

    debts.forEach(d => {
      const amount = parseFloat(d.amount);
      const paid = parseFloat(d.paid_amount);
      if (d.type === 'lent') totalLent += amount;
      if (d.type === 'borrowed') totalBorrowed += amount;
      if (d.status !== 'paid') totalPending += (amount - paid);
      if (d.status === 'overdue') overdueCount++;
      if (d.status !== 'paid') activeCount++;
      if (d.status === 'paid') settledCount++;
    });

    const lentRemaining = debts.filter(d => d.type === 'lent' && d.status !== 'paid')
      .reduce((s, d) => s + parseFloat(d.amount) - parseFloat(d.paid_amount), 0);
    const borrowedRemaining = debts.filter(d => d.type === 'borrowed' && d.status !== 'paid')
      .reduce((s, d) => s + parseFloat(d.amount) - parseFloat(d.paid_amount), 0);
    const netBalance = lentRemaining - borrowedRemaining;

    const peopleCount = await query(
      'SELECT COUNT(*) FROM debtors WHERE user_id = $1 AND is_deleted = false',
      [userId]
    );

    const total = debts.length || 1;

    res.json({
      success: true,
      data: {
        totalLent,
        totalBorrowed,
        totalPending,
        netBalance,
        overdueCount,
        activeCount,
        settledCount,
        totalCount: debts.length,
        recoveryRate: Math.round((settledCount / total) * 100),
        peopleCount: parseInt(peopleCount.rows[0].count),
      },
    });
  } catch (err) { next(err); }
}

module.exports = { getDashboard };
