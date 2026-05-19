// ============================================
// DebtFlow — Express Server Entry Point
// ============================================
require('dotenv').config();

const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const compression = require('compression');
const path = require('path');

const logger = require('./utils/logger');
const { testConnection } = require('./config/database');
const { apiLimiter } = require('./middleware/rateLimiter');
const { errorHandler, notFoundHandler } = require('./middleware/errorHandler');

// Route imports
const authRoutes = require('./routes/auth');
const debtRoutes = require('./routes/debts');
const paymentRoutes = require('./routes/payments');
const debtorRoutes = require('./routes/debtors');
const dashboardRoutes = require('./routes/dashboard');
const exportRoutes = require('./routes/export');

const app = express();
const PORT = process.env.PORT || 3000;

// ============================================
// SECURITY MIDDLEWARE
// ============================================
app.use(helmet({
  contentSecurityPolicy: false, // Allow inline scripts for frontend
  crossOriginEmbedderPolicy: false,
}));

app.use(cors({
  origin: process.env.FRONTEND_URL || '*',
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
}));

// ============================================
// PERFORMANCE MIDDLEWARE
// ============================================
app.use(compression());
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: false, limit: '10mb' }));

// Trust proxy (for rate limiting behind reverse proxies like Vercel)
app.set('trust proxy', 1);

// ============================================
// RATE LIMITING
// ============================================
app.use('/api/', apiLimiter);

// ============================================
// SERVE STATIC FRONTEND FILES
// ============================================
app.use(express.static(path.join(__dirname, '..', 'frontend')));

// Health check (before auth-protected routes)
app.get('/api/health', (req, res) => {
  res.json({ success: true, message: 'DebtFlow API is running', timestamp: new Date().toISOString() });
});

// ============================================
// API ROUTES
// ============================================
app.use('/api/auth', authRoutes);
app.use('/api/debts', debtRoutes);
app.use('/api', paymentRoutes);  // /api/debts/:id/payments + /api/transactions
app.use('/api/debtors', debtorRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/export', exportRoutes);



// ============================================
// FRONTEND ROUTES (SPA fallback)
// ============================================
app.get('*', (req, res, next) => {
  if (req.path.startsWith('/api/')) return next();
  res.sendFile(path.join(__dirname, '..', 'frontend', 'index.html'));
});

// ============================================
// ERROR HANDLING
// ============================================
app.use(notFoundHandler);
app.use(errorHandler);

// ============================================
// START SERVER
// ============================================
async function startServer() {
  const dbConnected = await testConnection();
  if (!dbConnected) {
    logger.error('Cannot start server — database connection failed');
    process.exit(1);
  }

  app.listen(PORT, () => {
    logger.info(`DebtFlow API running on port ${PORT}`);
    logger.info(`Environment: ${process.env.NODE_ENV || 'development'}`);
  });
}

// Handle uncaught errors
process.on('unhandledRejection', (err) => {
  logger.error('Unhandled rejection', { error: err.message, stack: err.stack });
});

process.on('uncaughtException', (err) => {
  logger.error('Uncaught exception', { error: err.message, stack: err.stack });
  process.exit(1);
});

startServer();

module.exports = app; // For Vercel serverless
