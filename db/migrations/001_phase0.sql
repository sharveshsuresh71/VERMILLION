-- Phase 0: users and roles, ownership, per-step approvals, resume cursor, audit trail.
CREATE TABLE IF NOT EXISTS users (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email       TEXT NOT NULL UNIQUE,
  name        TEXT,
  role        TEXT NOT NULL DEFAULT 'viewer' CHECK (role IN ('viewer', 'operator', 'approver', 'admin')),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE recordings ADD COLUMN IF NOT EXISTS owner_id UUID REFERENCES users(id);

ALTER TABLE runs ADD COLUMN IF NOT EXISTS started_by UUID REFERENCES users(id);
ALTER TABLE runs ADD COLUMN IF NOT EXISTS current_step_index INT NOT NULL DEFAULT 0;
ALTER TABLE runs ADD COLUMN IF NOT EXISTS pending_approval JSONB;   -- {stepId, index, action, target, value, payloadHash}

ALTER TABLE schedules ADD COLUMN IF NOT EXISTS owner_id UUID REFERENCES users(id);

-- One row per approved step AND the exact payload the approver saw.
CREATE TABLE IF NOT EXISTS approvals (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  run_id        TEXT NOT NULL REFERENCES runs(id),
  step_id       TEXT NOT NULL,
  payload_hash  TEXT NOT NULL,
  approved_by   UUID NOT NULL REFERENCES users(id),
  approved_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (run_id, step_id, payload_hash)
);

-- Append-only record of who did what.
CREATE TABLE IF NOT EXISTS audit_log (
  id          BIGSERIAL PRIMARY KEY,
  actor_id    UUID REFERENCES users(id),
  action      TEXT NOT NULL,
  target      TEXT,
  detail      JSONB,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
