// ============================================
// DebtFlow — Auth Controller
// ============================================
const bcrypt = require('bcryptjs');
const { query } = require('../config/database');
const { generateAccessToken, generateRefreshToken, verifyRefreshToken } = require('../middleware/auth');
const { generateToken } = require('../utils/helpers');
const logger = require('../utils/logger');

const SALT_ROUNDS = 12;
const MAX_FAILED_ATTEMPTS = 5;
const LOCK_DURATION_MS = 30 * 60 * 1000; // 30 minutes

/**
 * POST /api/auth/signup
 */
async function signup(req, res, next) {
  try {
    const { email, password, fullName } = req.body;

    // Check if email already exists
    const existing = await query('SELECT id FROM users WHERE email = $1 AND is_deleted = false', [email]);
    if (existing.rows.length > 0) {
      return res.status(409).json({ success: false, message: 'An account with this email already exists.' });
    }

    // Hash password
    const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);

    // Generate initials from name
    const initials = fullName.split(' ').map(w => w[0]).join('').toUpperCase().slice(0, 2);

    // Generate email verification token
    const verificationToken = generateToken();
    const verificationExpires = new Date(Date.now() + 24 * 60 * 60 * 1000); // 24h

    // Insert user
    const result = await query(
      `INSERT INTO users (email, password_hash, full_name, avatar_initials, email_verification_token, email_verification_expires)
       VALUES ($1, $2, $3, $4, $5, $6) RETURNING id, email, full_name, avatar_initials, currency`,
      [email, passwordHash, fullName, initials, verificationToken, verificationExpires]
    );

    const user = result.rows[0];

    // Generate tokens
    const accessToken = generateAccessToken(user.id, user.email);
    const refreshToken = generateRefreshToken(user.id, user.email);

    // Store hashed refresh token
    const refreshHash = await bcrypt.hash(refreshToken, 10);
    await query('UPDATE users SET refresh_token_hash = $1 WHERE id = $2', [refreshHash, user.id]);

    // Log activity
    await query(
      `INSERT INTO activity_logs (user_id, activity, metadata) VALUES ($1, 'user_signup', $2)`,
      [user.id, JSON.stringify({ email: user.email })]
    );

    logger.info('New user signup', { userId: user.id, email: user.email });

    res.status(201).json({
      success: true,
      message: 'Account created successfully!',
      data: {
        user: {
          id: user.id,
          email: user.email,
          fullName: user.full_name,
          initials: user.avatar_initials,
          currency: user.currency,
        },
        accessToken,
        refreshToken,
      },
    });
  } catch (err) {
    next(err);
  }
}

/**
 * POST /api/auth/login
 */
async function login(req, res, next) {
  try {
    const { email, password } = req.body;

    // Find user
    const result = await query(
      'SELECT * FROM users WHERE email = $1 AND is_deleted = false',
      [email]
    );

    if (result.rows.length === 0) {
      return res.status(401).json({ success: false, message: 'Invalid email or password.' });
    }

    const user = result.rows[0];

    // Check if account is locked
    if (user.locked_until && new Date(user.locked_until) > new Date()) {
      const mins = Math.ceil((new Date(user.locked_until) - new Date()) / 60000);
      return res.status(423).json({
        success: false,
        message: `Account is locked. Try again in ${mins} minute${mins > 1 ? 's' : ''}.`,
      });
    }

    // Verify password
    const isMatch = await bcrypt.compare(password, user.password_hash);
    if (!isMatch) {
      // Increment failed attempts
      const attempts = user.failed_login_attempts + 1;
      const updates = { failed_login_attempts: attempts };

      if (attempts >= MAX_FAILED_ATTEMPTS) {
        updates.locked_until = new Date(Date.now() + LOCK_DURATION_MS);
        await query(
          'UPDATE users SET failed_login_attempts = $1, locked_until = $2 WHERE id = $3',
          [attempts, updates.locked_until, user.id]
        );
        return res.status(423).json({
          success: false,
          message: 'Account locked due to too many failed attempts. Try again in 30 minutes.',
        });
      }

      await query('UPDATE users SET failed_login_attempts = $1 WHERE id = $2', [attempts, user.id]);
      return res.status(401).json({ success: false, message: 'Invalid email or password.' });
    }

    // Generate tokens
    const accessToken = generateAccessToken(user.id, user.email);
    const refreshToken = generateRefreshToken(user.id, user.email);

    // Store hashed refresh token + reset failed attempts
    const refreshHash = await bcrypt.hash(refreshToken, 10);
    await query(
      `UPDATE users SET refresh_token_hash = $1, failed_login_attempts = 0, locked_until = NULL, last_login_at = NOW() WHERE id = $2`,
      [refreshHash, user.id]
    );

    // Log activity
    await query(
      `INSERT INTO activity_logs (user_id, activity, ip_address, user_agent)
       VALUES ($1, 'user_login', $2, $3)`,
      [user.id, req.ip, req.get('user-agent')]
    );

    logger.info('User login', { userId: user.id });

    res.json({
      success: true,
      message: 'Login successful!',
      data: {
        user: {
          id: user.id,
          email: user.email,
          fullName: user.full_name,
          initials: user.avatar_initials,
          currency: user.currency,
          notificationsEnabled: user.notifications_enabled,
          emailVerified: user.email_verified,
        },
        accessToken,
        refreshToken,
      },
    });
  } catch (err) {
    next(err);
  }
}

/**
 * POST /api/auth/refresh
 */
async function refreshTokenHandler(req, res, next) {
  try {
    const { refreshToken } = req.body;
    if (!refreshToken) {
      return res.status(400).json({ success: false, message: 'Refresh token is required.' });
    }

    // Verify the refresh token JWT
    let decoded;
    try {
      decoded = verifyRefreshToken(refreshToken);
    } catch {
      return res.status(401).json({ success: false, message: 'Invalid or expired refresh token.' });
    }

    // Find user and check stored refresh token hash
    const result = await query('SELECT id, email, refresh_token_hash FROM users WHERE id = $1 AND is_deleted = false', [decoded.userId]);
    if (result.rows.length === 0) {
      return res.status(401).json({ success: false, message: 'User not found.' });
    }

    const user = result.rows[0];

    // Verify refresh token matches stored hash
    if (!user.refresh_token_hash) {
      return res.status(401).json({ success: false, message: 'Session invalidated. Please log in again.' });
    }

    const isValid = await bcrypt.compare(refreshToken, user.refresh_token_hash);
    if (!isValid) {
      return res.status(401).json({ success: false, message: 'Invalid refresh token. Please log in again.' });
    }

    // Issue new tokens (token rotation for security)
    const newAccessToken = generateAccessToken(user.id, user.email);
    const newRefreshToken = generateRefreshToken(user.id, user.email);

    // Store new refresh token hash
    const newHash = await bcrypt.hash(newRefreshToken, 10);
    await query('UPDATE users SET refresh_token_hash = $1 WHERE id = $2', [newHash, user.id]);

    res.json({
      success: true,
      data: {
        accessToken: newAccessToken,
        refreshToken: newRefreshToken,
      },
    });
  } catch (err) {
    next(err);
  }
}

/**
 * POST /api/auth/logout
 */
async function logout(req, res, next) {
  try {
    // Invalidate refresh token
    await query('UPDATE users SET refresh_token_hash = NULL WHERE id = $1', [req.user.id]);
    res.json({ success: true, message: 'Logged out successfully.' });
  } catch (err) {
    next(err);
  }
}

/**
 * POST /api/auth/forgot-password
 */
async function forgotPassword(req, res, next) {
  try {
    const { email } = req.body;
    if (!email) {
      return res.status(400).json({ success: false, message: 'Email is required.' });
    }

    // Always return success to prevent email enumeration
    const result = await query('SELECT id FROM users WHERE email = $1 AND is_deleted = false', [email]);
    if (result.rows.length > 0) {
      const token = generateToken();
      const expires = new Date(Date.now() + 60 * 60 * 1000); // 1 hour

      await query(
        'UPDATE users SET password_reset_token = $1, password_reset_expires = $2 WHERE id = $3',
        [token, expires, result.rows[0].id]
      );

      // TODO: Send email with reset link containing the token
      logger.info('Password reset requested', { userId: result.rows[0].id });
    }

    res.json({
      success: true,
      message: 'If an account with that email exists, a password reset link has been sent.',
    });
  } catch (err) {
    next(err);
  }
}

/**
 * POST /api/auth/reset-password
 */
async function resetPassword(req, res, next) {
  try {
    const { token, newPassword } = req.body;
    if (!token || !newPassword) {
      return res.status(400).json({ success: false, message: 'Token and new password are required.' });
    }

    if (newPassword.length < 8) {
      return res.status(400).json({ success: false, message: 'Password must be at least 8 characters.' });
    }

    const result = await query(
      `SELECT id FROM users WHERE password_reset_token = $1 AND password_reset_expires > NOW() AND is_deleted = false`,
      [token]
    );

    if (result.rows.length === 0) {
      return res.status(400).json({ success: false, message: 'Invalid or expired reset token.' });
    }

    const passwordHash = await bcrypt.hash(newPassword, SALT_ROUNDS);
    await query(
      `UPDATE users SET password_hash = $1, password_reset_token = NULL, password_reset_expires = NULL,
       failed_login_attempts = 0, locked_until = NULL WHERE id = $2`,
      [passwordHash, result.rows[0].id]
    );

    logger.info('Password reset completed', { userId: result.rows[0].id });

    res.json({ success: true, message: 'Password has been reset successfully. You can now log in.' });
  } catch (err) {
    next(err);
  }
}

/**
 * GET /api/auth/me — Get current user profile
 */
async function getProfile(req, res, next) {
  try {
    const result = await query(
      `SELECT id, email, full_name, avatar_initials, currency, notifications_enabled, email_verified, created_at
       FROM users WHERE id = $1 AND is_deleted = false`,
      [req.user.id]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'User not found.' });
    }

    const u = result.rows[0];
    res.json({
      success: true,
      data: {
        id: u.id,
        email: u.email,
        fullName: u.full_name,
        initials: u.avatar_initials,
        currency: u.currency,
        notificationsEnabled: u.notifications_enabled,
        emailVerified: u.email_verified,
        createdAt: u.created_at,
      },
    });
  } catch (err) {
    next(err);
  }
}

/**
 * PUT /api/auth/profile — Update user profile
 */
async function updateProfile(req, res, next) {
  try {
    const { fullName, currency, notificationsEnabled } = req.body;
    const updates = [];
    const values = [];
    let idx = 1;

    if (fullName !== undefined) {
      updates.push(`full_name = $${idx}`);
      values.push(fullName.trim().replace(/[<>]/g, ''));
      idx++;
      // Update initials
      const initials = fullName.split(' ').map(w => w[0]).join('').toUpperCase().slice(0, 2);
      updates.push(`avatar_initials = $${idx}`);
      values.push(initials);
      idx++;
    }
    if (currency !== undefined && ['₹', '$', '€', '£'].includes(currency)) {
      updates.push(`currency = $${idx}`);
      values.push(currency);
      idx++;
    }
    if (notificationsEnabled !== undefined) {
      updates.push(`notifications_enabled = $${idx}`);
      values.push(!!notificationsEnabled);
      idx++;
    }

    if (updates.length === 0) {
      return res.status(400).json({ success: false, message: 'No valid fields to update.' });
    }

    values.push(req.user.id);
    const result = await query(
      `UPDATE users SET ${updates.join(', ')} WHERE id = $${idx} AND is_deleted = false
       RETURNING id, email, full_name, avatar_initials, currency, notifications_enabled`,
      values
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'User not found.' });
    }

    const u = result.rows[0];
    res.json({
      success: true,
      message: 'Profile updated.',
      data: {
        id: u.id,
        email: u.email,
        fullName: u.full_name,
        initials: u.avatar_initials,
        currency: u.currency,
        notificationsEnabled: u.notifications_enabled,
      },
    });
  } catch (err) {
    next(err);
  }
}

/**
 * DELETE /api/auth/account — Soft-delete account
 */
async function deleteAccount(req, res, next) {
  try {
    const { password } = req.body;
    if (!password) {
      return res.status(400).json({ success: false, message: 'Password confirmation is required.' });
    }

    const result = await query('SELECT password_hash FROM users WHERE id = $1 AND is_deleted = false', [req.user.id]);
    if (result.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'User not found.' });
    }

    const isMatch = await bcrypt.compare(password, result.rows[0].password_hash);
    if (!isMatch) {
      return res.status(401).json({ success: false, message: 'Incorrect password.' });
    }

    // Soft delete user and all their data
    await query(
      `UPDATE users SET is_deleted = true, deleted_at = NOW(), refresh_token_hash = NULL, email = email || '_deleted_' || id WHERE id = $1`,
      [req.user.id]
    );

    logger.info('Account deleted', { userId: req.user.id });

    res.json({ success: true, message: 'Account has been deleted.' });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  signup, login, refreshTokenHandler, logout,
  forgotPassword, resetPassword,
  getProfile, updateProfile, deleteAccount,
};
