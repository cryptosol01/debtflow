-- ============================================
-- Migration: Add multi-currency support to debts table
-- Run this on existing databases to add currency columns
-- ============================================

ALTER TABLE debts ADD COLUMN IF NOT EXISTS currency_code VARCHAR(5) DEFAULT 'INR';
ALTER TABLE debts ADD COLUMN IF NOT EXISTS currency_symbol VARCHAR(5) DEFAULT '₹';

-- Create index for currency-based queries
CREATE INDEX IF NOT EXISTS idx_debts_currency ON debts(user_id, currency_code) WHERE is_deleted = false;
