-- Email/password authentication. Passwords are stored as scrypt hashes, never plaintext.
ALTER TABLE users ADD COLUMN IF NOT EXISTS password_hash TEXT;
