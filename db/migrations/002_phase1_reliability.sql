-- Phase 1: leases for running work, a marker for the step in flight, and a ledger of external effects.
ALTER TABLE runs ADD COLUMN IF NOT EXISTS lease_owner TEXT;
ALTER TABLE runs ADD COLUMN IF NOT EXISTS lease_expires_at TIMESTAMPTZ;
ALTER TABLE runs ADD COLUMN IF NOT EXISTS in_flight JSONB;   -- {stepId, key, startedAt} while a step is executing

CREATE INDEX IF NOT EXISTS runs_claim_idx ON runs (status, created_at);
CREATE INDEX IF NOT EXISTS runs_lease_idx ON runs (status, lease_expires_at);

-- One row per external effect, keyed by a stable hash of (recording, step, payload).
-- States: started (in doubt until resolved) -> sent | unknown. A definite rejection deletes the row so a retry is allowed.
CREATE TABLE IF NOT EXISTS effects (
  key         TEXT PRIMARY KEY,
  run_id      TEXT NOT NULL REFERENCES runs(id),
  step_id     TEXT NOT NULL,
  status      TEXT NOT NULL CHECK (status IN ('started', 'sent', 'unknown')),
  detail      TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Planning claims: a recording being planned is marked 'planning' with a timestamp so a crashed planner can be recovered.
ALTER TABLE recordings ADD COLUMN IF NOT EXISTS claimed_at TIMESTAMPTZ;
