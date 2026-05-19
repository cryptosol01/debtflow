-- ============================================
-- DebtFlow — Complete PostgreSQL Schema
-- Designed for Supabase (free tier compatible)
-- ============================================

-- Enable UUID generation
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ============================================
-- 1. USERS TABLE
-- ============================================
CREATE TABLE users (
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
);

CREATE INDEX idx_users_email ON users(email) WHERE is_deleted = false;
CREATE INDEX idx_users_verification_token ON users(email_verification_token) WHERE email_verification_token IS NOT NULL;
CREATE INDEX idx_users_reset_token ON users(password_reset_token) WHERE password_reset_token IS NOT NULL;

-- ============================================
-- 2. DEBTORS (People) TABLE
-- ============================================
CREATE TABLE debtors (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name VARCHAR(150) NOT NULL,
    phone VARCHAR(20),
    email VARCHAR(255),
    notes TEXT,
    avatar_color VARCHAR(10) DEFAULT '#6366f1',
    trust_score INTEGER DEFAULT 70 CHECK (trust_score >= 0 AND trust_score <= 100),
    is_deleted BOOLEAN DEFAULT false,
    deleted_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_debtors_user ON debtors(user_id) WHERE is_deleted = false;
CREATE INDEX idx_debtors_name ON debtors(user_id, name) WHERE is_deleted = false;

-- ============================================
-- 3. DEBTS TABLE
-- ============================================
CREATE TYPE debt_type AS ENUM ('lent', 'borrowed');
CREATE TYPE debt_status AS ENUM ('pending', 'partial', 'overdue', 'paid');

CREATE TABLE debts (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    debtor_id UUID NOT NULL REFERENCES debtors(id) ON DELETE CASCADE,
    type debt_type NOT NULL,
    amount DECIMAL(15, 2) NOT NULL CHECK (amount > 0),
    paid_amount DECIMAL(15, 2) DEFAULT 0 CHECK (paid_amount >= 0),
    category VARCHAR(50) DEFAULT 'Personal',
    description TEXT,
    payment_method VARCHAR(50) DEFAULT 'Cash',
    due_date DATE NOT NULL,
    status debt_status DEFAULT 'pending',
    currency_code VARCHAR(5) DEFAULT 'INR',
    currency_symbol VARCHAR(5) DEFAULT '₹',
    is_deleted BOOLEAN DEFAULT false,
    deleted_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW(),

    -- Ensure paid_amount never exceeds amount
    CONSTRAINT chk_paid_lte_amount CHECK (paid_amount <= amount)
);

CREATE INDEX idx_debts_user ON debts(user_id) WHERE is_deleted = false;
CREATE INDEX idx_debts_debtor ON debts(debtor_id) WHERE is_deleted = false;
CREATE INDEX idx_debts_status ON debts(user_id, status) WHERE is_deleted = false;
CREATE INDEX idx_debts_due_date ON debts(user_id, due_date) WHERE is_deleted = false;
CREATE INDEX idx_debts_type ON debts(user_id, type) WHERE is_deleted = false;
CREATE INDEX idx_debts_created ON debts(user_id, created_at DESC) WHERE is_deleted = false;

-- ============================================
-- 4. PAYMENTS TABLE
-- ============================================
CREATE TABLE payments (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    debt_id UUID NOT NULL REFERENCES debts(id) ON DELETE CASCADE,
    debtor_id UUID NOT NULL REFERENCES debtors(id) ON DELETE CASCADE,
    amount DECIMAL(15, 2) NOT NULL CHECK (amount > 0),
    payment_method VARCHAR(50) DEFAULT 'Cash',
    note TEXT,
    payment_date DATE DEFAULT CURRENT_DATE,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_payments_debt ON payments(debt_id);
CREATE INDEX idx_payments_user ON payments(user_id);
CREATE INDEX idx_payments_date ON payments(user_id, payment_date DESC);

-- ============================================
-- 5. ACTIVITY LOGS TABLE
-- ============================================
CREATE TYPE activity_type AS ENUM (
    'debt_created', 'debt_updated', 'debt_deleted',
    'payment_recorded', 'debtor_created', 'debtor_updated',
    'user_login', 'user_signup', 'data_exported', 'data_cleared'
);

CREATE TABLE activity_logs (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    activity activity_type NOT NULL,
    entity_type VARCHAR(50),
    entity_id UUID,
    metadata JSONB DEFAULT '{}',
    ip_address INET,
    user_agent TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_activity_user ON activity_logs(user_id, created_at DESC);
CREATE INDEX idx_activity_entity ON activity_logs(entity_type, entity_id);

-- ============================================
-- 6. AUDIT HISTORY TABLE
-- ============================================
CREATE TABLE audit_history (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    table_name VARCHAR(50) NOT NULL,
    record_id UUID NOT NULL,
    action VARCHAR(10) NOT NULL, -- INSERT, UPDATE, DELETE
    old_data JSONB,
    new_data JSONB,
    changed_fields TEXT[],
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX idx_audit_user ON audit_history(user_id, created_at DESC);
CREATE INDEX idx_audit_record ON audit_history(table_name, record_id);

-- ============================================
-- AUTO-UPDATE TIMESTAMPS TRIGGER
-- ============================================
CREATE OR REPLACE FUNCTION update_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_users_updated_at BEFORE UPDATE ON users
    FOR EACH ROW EXECUTE FUNCTION update_updated_at();

CREATE TRIGGER trg_debtors_updated_at BEFORE UPDATE ON debtors
    FOR EACH ROW EXECUTE FUNCTION update_updated_at();

CREATE TRIGGER trg_debts_updated_at BEFORE UPDATE ON debts
    FOR EACH ROW EXECUTE FUNCTION update_updated_at();

-- ============================================
-- AUTO-UPDATE DEBT STATUS FUNCTION
-- Called after payment inserts/updates
-- ============================================
CREATE OR REPLACE FUNCTION update_debt_status()
RETURNS TRIGGER AS $$
DECLARE
    debt_record RECORD;
BEGIN
    SELECT * INTO debt_record FROM debts WHERE id = NEW.debt_id;
    
    IF debt_record.paid_amount >= debt_record.amount THEN
        UPDATE debts SET status = 'paid' WHERE id = NEW.debt_id;
    ELSIF debt_record.paid_amount > 0 THEN
        UPDATE debts SET status = 'partial' WHERE id = NEW.debt_id;
    ELSIF debt_record.due_date < CURRENT_DATE THEN
        UPDATE debts SET status = 'overdue' WHERE id = NEW.debt_id;
    ELSE
        UPDATE debts SET status = 'pending' WHERE id = NEW.debt_id;
    END IF;
    
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- ============================================
-- ROW LEVEL SECURITY (Supabase)
-- Users can only access their own data
-- ============================================
ALTER TABLE debtors ENABLE ROW LEVEL SECURITY;
ALTER TABLE debts ENABLE ROW LEVEL SECURITY;
ALTER TABLE payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE activity_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_history ENABLE ROW LEVEL SECURITY;

-- Note: RLS policies are handled at the application level
-- via JWT user_id checks in every query. If using Supabase
-- direct client, add policies like:
-- CREATE POLICY "Users can only see their own debtors"
--   ON debtors FOR ALL USING (user_id = auth.uid());
