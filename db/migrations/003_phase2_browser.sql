-- Phase 2: a screenshot after every executed browser step, so each run shows what happened.
CREATE TABLE IF NOT EXISTS screenshots (
  id          BIGSERIAL PRIMARY KEY,
  run_id      TEXT NOT NULL REFERENCES runs(id),
  step_id     TEXT NOT NULL,
  png         BYTEA NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS screenshots_run_idx ON screenshots (run_id, step_id);
