// ============================================
// DebtFlow — Debtor (People) Routes
// ============================================
const express = require('express');
const router = express.Router();
const { authenticate } = require('../middleware/auth');
const { validateUUID } = require('../middleware/validate');
const ctrl = require('../controllers/debtorController');

router.use(authenticate);

router.get('/', ctrl.getDebtors);
router.put('/:id', validateUUID('id'), ctrl.updateDebtor);

module.exports = router;
