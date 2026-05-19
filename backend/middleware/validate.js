// ============================================
// DebtFlow — Input Validation Middleware
// ============================================
const validator = require('validator');
const { sanitizeString } = require('../utils/helpers');

/**
 * Validate signup input
 */
function validateSignup(req, res, next) {
  const errors = [];
  const { email, password, fullName } = req.body;

  if (!email || !validator.isEmail(email)) {
    errors.push('Please provide a valid email address.');
  }

  if (!password || password.length < 8) {
    errors.push('Password must be at least 8 characters.');
  }
  if (password && !/(?=.*[a-z])(?=.*[A-Z])(?=.*\d)/.test(password)) {
    errors.push('Password must contain uppercase, lowercase, and a number.');
  }

  if (!fullName || fullName.trim().length < 2) {
    errors.push('Please provide your full name (at least 2 characters).');
  }
  if (fullName && fullName.length > 150) {
    errors.push('Name must be under 150 characters.');
  }

  if (errors.length > 0) {
    return res.status(400).json({ success: false, message: errors[0], errors });
  }

  // Sanitize
  req.body.email = validator.normalizeEmail(email);
  req.body.fullName = sanitizeString(fullName);
  next();
}

/**
 * Validate login input
 */
function validateLogin(req, res, next) {
  const { email, password } = req.body;

  if (!email || !validator.isEmail(email)) {
    return res.status(400).json({ success: false, message: 'Please provide a valid email.' });
  }
  if (!password) {
    return res.status(400).json({ success: false, message: 'Password is required.' });
  }

  req.body.email = validator.normalizeEmail(email);
  next();
}

/**
 * Validate debt creation/update input
 */
function validateDebt(req, res, next) {
  const errors = [];
  const { debtorName, type, amount, dueDate, category, paymentMethod } = req.body;

  if (!debtorName || debtorName.trim().length < 1) {
    errors.push('Person name is required.');
  }
  if (debtorName && debtorName.length > 150) {
    errors.push('Person name must be under 150 characters.');
  }

  if (!type || !['lent', 'borrowed'].includes(type)) {
    errors.push('Type must be "lent" or "borrowed".');
  }

  const amountNum = parseFloat(amount);
  if (!amount || isNaN(amountNum) || amountNum <= 0 || amountNum > 99999999.99) {
    errors.push('Amount must be a positive number (max 99,999,999.99).');
  }

  if (!dueDate || !validator.isDate(dueDate)) {
    errors.push('Please provide a valid due date.');
  }

  const validCategories = ['Personal', 'Business', 'Emergency', 'Travel', 'Shopping', 'Food', 'Other'];
  if (category && !validCategories.includes(category)) {
    errors.push('Invalid category.');
  }

  const validMethods = ['Cash', 'UPI', 'Bank Transfer', 'Card', 'Other'];
  if (paymentMethod && !validMethods.includes(paymentMethod)) {
    errors.push('Invalid payment method.');
  }

  if (errors.length > 0) {
    return res.status(400).json({ success: false, message: errors[0], errors });
  }

  // Sanitize
  req.body.debtorName = sanitizeString(debtorName);
  req.body.amount = amountNum;
  req.body.description = req.body.description ? sanitizeString(req.body.description) : '';
  req.body.category = category || 'Personal';
  req.body.paymentMethod = paymentMethod || 'Cash';
  next();
}

/**
 * Validate payment input
 */
function validatePayment(req, res, next) {
  const errors = [];
  const { amount, paymentMethod } = req.body;

  const amountNum = parseFloat(amount);
  if (!amount || isNaN(amountNum) || amountNum <= 0) {
    errors.push('Payment amount must be a positive number.');
  }

  const validMethods = ['Cash', 'UPI', 'Bank Transfer', 'Card', 'Other'];
  if (paymentMethod && !validMethods.includes(paymentMethod)) {
    errors.push('Invalid payment method.');
  }

  if (errors.length > 0) {
    return res.status(400).json({ success: false, message: errors[0], errors });
  }

  req.body.amount = amountNum;
  req.body.paymentMethod = paymentMethod || 'Cash';
  req.body.note = req.body.note ? sanitizeString(req.body.note) : '';
  next();
}

/**
 * Validate UUID parameter
 */
function validateUUID(paramName) {
  return (req, res, next) => {
    const id = req.params[paramName];
    if (!id || !validator.isUUID(id)) {
      return res.status(400).json({ success: false, message: 'Invalid ID format.' });
    }
    next();
  };
}

module.exports = { validateSignup, validateLogin, validateDebt, validatePayment, validateUUID };
