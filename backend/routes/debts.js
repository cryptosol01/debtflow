// ============================================
// DebtFlow — Debt Routes
// ============================================
const express = require('express');
const router = express.Router();
const { authenticate } = require('../middleware/auth');
const { validateDebt, validateUUID } = require('../middleware/validate');
const ctrl = require('../controllers/debtController');

router.use(authenticate); // All routes require auth

router.get('/', ctrl.getDebts);
router.get('/:id', validateUUID('id'), ctrl.getDebt);
router.post('/', validateDebt, ctrl.createDebt);
router.put('/:id', validateUUID('id'), ctrl.updateDebt);
router.delete('/:id', validateUUID('id'), ctrl.deleteDebt);

module.exports = router;
