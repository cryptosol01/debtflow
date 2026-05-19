// ============================================
// DebtFlow — Database Connection
// Supports: PostgreSQL (production) or pg-mem (local dev)
// ============================================
const logger = require('../utils/logger');
const path = require('path');
const fs = require('fs');

let pool;
let isMemoryMode = false;

/**
 * Initialize the database — either real PostgreSQL or in-memory
 */
async function initDatabase() {
  if (process.env.DATABASE_URL) {
    // ── PRODUCTION: Real PostgreSQL ──
    const { Pool } = require('pg');
    pool = new Pool({
      connectionString: process.env.DATABASE_URL,
      ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: false } : false,
      max: 20,
      idleTimeoutMillis: 30000,
      connectionTimeoutMillis: 10000,
    });
    pool.on('error', (err) => {
      logger.error('PostgreSQL pool error', { error: err.message });
    });
    logger.info('Using PostgreSQL database');
  } else {
    // ── LOCAL DEV: In-memory pg-mem ──
    isMemoryMode = true;
    const { newDb, DataType } = require('pg-mem');
    const { v4: uuidv4 } = require('uuid');

    const mem = newDb({ autoCreateForeignKeyIndices: true });

    // Register uuid_generate_v4() function
    mem.public.registerFunction({
      name: 'uuid_generate_v4',
      returns: DataType.uuid,
      implementation: () => uuidv4(),
    });

    // Register NOW() override for consistency
    mem.public.registerFunction({
      name: 'gen_random_uuid',
      returns: DataType.uuid,
      implementation: () => uuidv4(),
    });

    // Load and execute the schema (simplified for pg-mem)
    const schemaPath = path.join(__dirname, '..', '..', 'database', 'schema.sql');
    if (fs.existsSync(schemaPath)) {
      let schema = fs.readFileSync(schemaPath, 'utf8');

      // Remove features pg-mem doesn't support
      schema = schema.replace(/CREATE EXTENSION.*?;/gs, '');
      schema = schema.replace(/ALTER TABLE.*?ENABLE ROW LEVEL SECURITY;/g, '');
      schema = schema.replace(/CREATE INDEX.*?;/g, '');
      schema = schema.replace(/CREATE OR REPLACE FUNCTION[\s\S]*?LANGUAGE plpgsql;/g, '');
      schema = schema.replace(/CREATE TRIGGER[\s\S]*?update_updated_at\(\);/g, '');
      schema = schema.replace(/INET/g, 'TEXT');
      schema = schema.replace(/DECIMAL\(\d+,\s*\d+\)/g, 'DECIMAL');
      schema = schema.replace(/-- .*$/gm, ''); // Remove SQL comments

      // Execute each statement separately
      const statements = schema.split(';').map(s => s.trim()).filter(s => s.length > 10);
      for (const stmt of statements) {
        try {
          mem.public.none(stmt + ';');
        } catch (err) {
          // Skip statements that fail (triggers, functions, etc.)
          logger.debug(`Skipped SQL: ${stmt.substring(0, 60)}... (${err.message})`);
        }
      }
      logger.info('In-memory database schema loaded');
    } else {
      logger.warn('Schema file not found, creating tables manually');
      createTablesManually(mem);
    }

    // Create a pool-like adapter from pg-mem
    const adapter = mem.adapters.createPg();
    pool = new adapter.Pool();

    logger.info('Using IN-MEMORY database (demo mode — data resets on restart)');
  }
}

/**
 * Fallback: Create tables manually if schema.sql isn't found
 */
function createTablesManually(mem) {
  const stmts = [
    `CREATE TYPE debt_type AS ENUM ('lent', 'borrowed')`,
    `CREATE TYPE debt_status AS ENUM ('pending', 'partial', 'overdue', 'paid')`,
    `CREATE TYPE activity_type AS ENUM ('debt_created','debt_updated','debt_deleted','payment_recorded','debtor_created','debtor_updated','user_login','user_signup','data_exported','data_cleared')`,

    `CREATE TABLE users (
      id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
      email VARCHAR(255) UNIQUE NOT NULL,
      password_hash VARCHAR(255) NOT NULL,
      full_name VARCHAR(150) NOT NULL,
      avatar_initials VARCHAR(4),
      currency VARCHAR(5) DEFAULT '₹',
      notifications_enabled BOOLEAN DEFAULT true,
      email_verified BOOLEAN DEFAULT false,
      email_verification_token VARCHAR(255),
      email_verification_expires TIMESTAMPTZ,
      password_reset_token VARCHAR(255),
      password_reset_expires TIMESTAMPTZ,
      refresh_token_hash VARCHAR(255),
      failed_login_attempts INTEGER DEFAULT 0,
      locked_until TIMESTAMPTZ,
      last_login_at TIMESTAMPTZ,
      is_deleted BOOLEAN DEFAULT false,
      deleted_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ DEFAULT NOW(),
      updated_at TIMESTAMPTZ DEFAULT NOW()
    )`,

    `CREATE TABLE debtors (
      id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
      user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name VARCHAR(150) NOT NULL,
      phone VARCHAR(20),
      email VARCHAR(255),
      notes TEXT,
      avatar_color VARCHAR(10) DEFAULT '#6366f1',
      trust_score INTEGER DEFAULT 70,
      is_deleted BOOLEAN DEFAULT false,
      deleted_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ DEFAULT NOW(),
      updated_at TIMESTAMPTZ DEFAULT NOW()
    )`,

    `CREATE TABLE debts (
      id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
      user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      debtor_id UUID NOT NULL REFERENCES debtors(id) ON DELETE CASCADE,
      type debt_type NOT NULL,
      amount DECIMAL(15, 2) NOT NULL,
      paid_amount DECIMAL(15, 2) DEFAULT 0,
      category VARCHAR(50) DEFAULT 'Personal',
      description TEXT,
      payment_method VARCHAR(50) DEFAULT 'Cash',
      due_date DATE NOT NULL,
      status debt_status DEFAULT 'pending',
      is_deleted BOOLEAN DEFAULT false,
      deleted_at TIMESTAMPTZ,
      created_at TIMESTAMPTZ DEFAULT NOW(),
      updated_at TIMESTAMPTZ DEFAULT NOW()
    )`,

    `CREATE TABLE payments (
      id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
      user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      debt_id UUID NOT NULL REFERENCES debts(id) ON DELETE CASCADE,
      debtor_id UUID NOT NULL REFERENCES debtors(id) ON DELETE CASCADE,
      amount DECIMAL(15, 2) NOT NULL,
      payment_method VARCHAR(50) DEFAULT 'Cash',
      note TEXT,
      payment_date DATE DEFAULT CURRENT_DATE,
      created_at TIMESTAMPTZ DEFAULT NOW()
    )`,

    `CREATE TABLE activity_logs (
      id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
      user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      activity activity_type NOT NULL,
      entity_type VARCHAR(50),
      entity_id UUID,
      metadata TEXT DEFAULT '{}',
      ip_address TEXT,
      user_agent TEXT,
      created_at TIMESTAMPTZ DEFAULT NOW()
    )`,

    `CREATE TABLE audit_history (
      id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
      user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      table_name VARCHAR(50) NOT NULL,
      record_id UUID NOT NULL,
      action VARCHAR(10) NOT NULL,
      old_data TEXT,
      new_data TEXT,
      changed_fields TEXT,
      created_at TIMESTAMPTZ DEFAULT NOW()
    )`,
  ];

  for (const stmt of stmts) {
    try {
      mem.public.none(stmt);
    } catch (err) {
      logger.debug(`Table creation skipped: ${err.message}`);
    }
  }
}

// ============================================
// Query helpers (same interface for both modes)
// ============================================

async function testConnection() {
  try {
    await initDatabase();
    const client = await pool.connect();
    const result = await client.query('SELECT NOW()');
    client.release();
    logger.info(`Database ready at ${result.rows[0].now}`);
    return true;
  } catch (err) {
    logger.error('Database connection failed', { error: err.message });
    return false;
  }
}

async function query(text, params) {
  const start = Date.now();
  try {
    const result = await pool.query(text, params);
    const duration = Date.now() - start;
    if (duration > 500) {
      logger.warn('Slow query', { text: text.substring(0, 80), duration });
    }
    return result;
  } catch (err) {
    logger.error('Query error', { text: text.substring(0, 80), error: err.message });
    throw err;
  }
}

async function transaction(callback) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await callback(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

module.exports = { pool: null, query, transaction, testConnection, isMemoryMode: () => isMemoryMode };
