-- Persist uploaded files and browser screenshots directly in Neon PostgreSQL.
CREATE TABLE IF NOT EXISTS object_storage (
  storage_key TEXT PRIMARY KEY,
  content_type TEXT NOT NULL DEFAULT 'application/octet-stream',
  data BYTEA NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
