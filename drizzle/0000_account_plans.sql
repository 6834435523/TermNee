CREATE TABLE IF NOT EXISTS account_plans (
  user_id TEXT PRIMARY KEY,
  revision INTEGER NOT NULL CHECK (revision > 0),
  payload TEXT NOT NULL CHECK (json_valid(payload)),
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
) WITHOUT ROWID;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS catalog_limits (
  user_id TEXT PRIMARY KEY,
  window_minute INTEGER NOT NULL,
  uses INTEGER NOT NULL CHECK (uses > 0)
) WITHOUT ROWID;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS oauth_attempts (
  state_hash TEXT PRIMARY KEY,
  verifier TEXT NOT NULL,
  nonce TEXT NOT NULL,
  expires_at INTEGER NOT NULL
) WITHOUT ROWID;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS oauth_attempts_expiry ON oauth_attempts (expires_at);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS auth_sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  expires_at INTEGER NOT NULL
) WITHOUT ROWID;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS auth_sessions_expiry ON auth_sessions (expires_at);
