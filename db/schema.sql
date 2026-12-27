CREATE TABLE IF NOT EXISTS recordings (
  id          TEXT PRIMARY KEY,
  title       TEXT NOT NULL,
  steps       JSONB NOT NULL,            -- [{action, target, value, note}]
  plan        JSONB,                     -- LLM-structured plan: steps, inputs, checks
  status      TEXT NOT NULL DEFAULT 'recorded', -- recorded | planned | approved
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS runs (
  id            TEXT PRIMARY KEY,
  recording_id  TEXT NOT NULL REFERENCES recordings(id),
  status        TEXT NOT NULL DEFAULT 'queued', -- queued | awaiting_approval | running | done | failed
  inputs        JSONB NOT NULL DEFAULT '{}',
  run_log       JSONB NOT NULL DEFAULT '[]',    -- [{ts, step, status, detail}]
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS schedules (
  id           TEXT PRIMARY KEY,
  recording_id TEXT NOT NULL REFERENCES recordings(id),
  cron         TEXT NOT NULL,            -- e.g. "0 8 * * 1" (weekday 08:00)
  inputs       JSONB NOT NULL DEFAULT '{}',
  last_run_at  TIMESTAMPTZ
);
