// ============================================
// DebtFlow — Export Routes
// ============================================
const express = require('express');
const router = express.Router();
const { authenticate } = require('../middleware/auth');
const ctrl = require('../controllers/exportController');

router.use(authenticate);

router.get('/json', ctrl.exportJSON);
router.get('/csv', ctrl.exportCSV);
router.delete('/clear', ctrl.clearUserData);

module.exports = router;
