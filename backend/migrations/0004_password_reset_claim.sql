ALTER TABLE password_reset_tokens ADD COLUMN claim_id TEXT;
CREATE UNIQUE INDEX users_email_ci_unique_idx ON users(email COLLATE NOCASE);
