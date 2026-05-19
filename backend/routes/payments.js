// ============================================
// DebtFlow — Payment & Transaction Routes
// ============================================
const express = require('express');
const router = express.Router();
const { authenticate } = require('../middleware/auth');
const { validatePayment, validateUUID } = require('../middleware/validate');
const ctrl = require('../controllers/paymentController');

router.use(authenticate);

// Record payment for a debt
router.post('/debts/:debtId/payments', validateUUID('debtId'), validatePayment, ctrl.recordPayment);

// Get payments for a debt
router.get('/debts/:debtId/payments', validateUUID('debtId'), ctrl.getPayments);

// Get all transactions (unified feed)
router.get('/transactions', ctrl.getTransactions);

module.exports = router;
