-- Phase 3: team workspaces, uploaded files, notification outbox, and object-storage keys for screenshots.

CREATE TABLE IF NOT EXISTS teams (
  id          UUID PRIMARY KEY,
  name        TEXT NOT NULL UNIQUE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
INSERT INTO teams (id, name) VALUES ('00000000-0000-0000-0000-000000000001', 'Default') ON CONFLICT DO NOTHING;

CREATE TABLE IF NOT EXISTS team_members (
  team_id   UUID NOT NULL REFERENCES teams(id),
  user_id   UUID NOT NULL REFERENCES users(id),
  added_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (team_id, user_id)
);

ALTER TABLE recordings ADD COLUMN IF NOT EXISTS team_id UUID REFERENCES teams(id);
UPDATE recordings SET team_id = '00000000-0000-0000-0000-000000000001' WHERE team_id IS NULL;
INSERT INTO team_members (team_id, user_id) SELECT '00000000-0000-0000-0000-000000000001', id FROM users ON CONFLICT DO NOTHING;

CREATE TABLE IF NOT EXISTS files (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  team_id     UUID NOT NULL REFERENCES teams(id),
  name        TEXT NOT NULL,
  mime        TEXT NOT NULL,
  size        INT NOT NULL,
  storage_key TEXT NOT NULL,
  uploaded_by UUID REFERENCES users(id),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Notification outbox: written by the worker, delivered by a dispatcher with retries.
CREATE TABLE IF NOT EXISTS notifications (
  id          BIGSERIAL PRIMARY KEY,
  run_id      TEXT REFERENCES runs(id),
  kind        TEXT NOT NULL,
  message     TEXT NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  sent_at     TIMESTAMPTZ,
  attempts    INT NOT NULL DEFAULT 0,
  last_error  TEXT
);
CREATE INDEX IF NOT EXISTS notifications_pending_idx ON notifications (sent_at, attempts);

-- Screenshots move to object storage; the database keeps only the key.
ALTER TABLE screenshots ALTER COLUMN png DROP NOT NULL;
ALTER TABLE screenshots ADD COLUMN IF NOT EXISTS storage_key TEXT;
