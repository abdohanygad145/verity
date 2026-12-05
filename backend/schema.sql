-- Apply to a NEW staging D1 database, not the existing production database.
CREATE TABLE IF NOT EXISTS oauth_flows (
 state_hash TEXT PRIMARY KEY, nonce TEXT NOT NULL, verifier TEXT NOT NULL, expires INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS oauth_expiry ON oauth_flows(expires);
CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS sessions (
 token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS session_user ON sessions(user_id);
CREATE INDEX IF NOT EXISTS session_expiry ON sessions(expires);
CREATE TABLE IF NOT EXISTS user_workspace (
 user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE, revision INTEGER NOT NULL, key_version INTEGER NOT NULL, iv TEXT NOT NULL, ciphertext TEXT NOT NULL, updated INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS quota (
 bucket TEXT PRIMARY KEY, used INTEGER NOT NULL, expires INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS quota_expiry ON quota(expires);
CREATE TABLE IF NOT EXISTS feedback (
 id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, category TEXT NOT NULL, created INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS user_usage (
 user_id TEXT PRIMARY KEY, short_used INTEGER NOT NULL, short_reset INTEGER NOT NULL,
 week_used INTEGER NOT NULL, week_reset INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS model_leases (
 user_id TEXT PRIMARY KEY, token TEXT NOT NULL, expires INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS lease_expiry ON model_leases(expires);

CREATE TABLE IF NOT EXISTS study_operations (
 user_id TEXT PRIMARY KEY, token_hash TEXT NOT NULL, category TEXT NOT NULL,
 remaining INTEGER NOT NULL CHECK(remaining>=0), expires INTEGER NOT NULL, files INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS study_operation_expiry ON study_operations(expires);

CREATE TABLE IF NOT EXISTS runtime_settings (key TEXT PRIMARY KEY,value TEXT NOT NULL,updated INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS blocked_users (user_id TEXT PRIMARY KEY,created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS personal_memory (user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,revision INTEGER NOT NULL,key_version INTEGER NOT NULL,iv TEXT NOT NULL,ciphertext TEXT NOT NULL,updated INTEGER NOT NULL);

-- Telegram links are one-time, and reminder content is encrypted before persistence.
CREATE TABLE IF NOT EXISTS telegram_codes (token_hash TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,expires INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS telegram_code_expiry ON telegram_codes(expires);
CREATE TABLE IF NOT EXISTS telegram_links (user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,chat_hash TEXT UNIQUE NOT NULL,key_version INTEGER NOT NULL,iv TEXT NOT NULL,ciphertext TEXT NOT NULL,created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS study_reminders (id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,due INTEGER NOT NULL,key_version INTEGER NOT NULL,iv TEXT NOT NULL,ciphertext TEXT NOT NULL,status TEXT NOT NULL CHECK(status IN ('pending','claimed','sent','failed')),created INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS reminder_due ON study_reminders(status,due);
CREATE INDEX IF NOT EXISTS reminder_user ON study_reminders(user_id,created);

CREATE TABLE IF NOT EXISTS support_tickets (id TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,key_version INTEGER NOT NULL,iv TEXT NOT NULL,ciphertext TEXT NOT NULL,created INTEGER NOT NULL,mail_status TEXT NOT NULL DEFAULT 'pending');
CREATE INDEX IF NOT EXISTS support_created ON support_tickets(created);

CREATE TABLE IF NOT EXISTS provider_health (provider TEXT NOT NULL,model TEXT NOT NULL,attempts INTEGER NOT NULL,successes INTEGER NOT NULL,total_ms INTEGER NOT NULL,last_status INTEGER NOT NULL,blocked_until INTEGER NOT NULL,updated INTEGER NOT NULL,PRIMARY KEY(provider,model));
