// ============================================
// DebtFlow — Auth Routes
// ============================================
const express = require('express');
const router = express.Router();
const { authenticate } = require('../middleware/auth');
const { authLimiter, resetLimiter } = require('../middleware/rateLimiter');
const { validateSignup, validateLogin } = require('../middleware/validate');
const ctrl = require('../controllers/authController');

// Public routes
router.post('/signup', authLimiter, validateSignup, ctrl.signup);
router.post('/login', authLimiter, validateLogin, ctrl.login);
router.post('/refresh', ctrl.refreshTokenHandler);
router.post('/forgot-password', resetLimiter, ctrl.forgotPassword);
router.post('/reset-password', resetLimiter, ctrl.resetPassword);

// Protected routes
router.post('/logout', authenticate, ctrl.logout);
router.get('/me', authenticate, ctrl.getProfile);
router.put('/profile', authenticate, ctrl.updateProfile);
router.delete('/account', authenticate, ctrl.deleteAccount);

module.exports = router;
