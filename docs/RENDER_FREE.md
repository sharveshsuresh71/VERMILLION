# Running the worker on Render's free plan

Use `render.free.yaml` (Web Service, plan `free`). The paid `render.yaml` (background worker) is for paid plans.

## What the free adapter adds
- `worker/health.js`: a read-only HTTP server, started only when Render sets `PORT`.
  - `GET /health`: liveness, no database call.
  - `GET /ready`: 200 only when the database answers and the job loop ticked within 8 heartbeats.
  - Every other path returns 404. There is no endpoint that runs jobs, lists runs, or approves steps.
- Job engine, leases, heartbeats, fenced writes, recovery, and shutdown are unchanged.

## Limitations (verified in code, not assumed)
- Free web services sleep after about 15 minutes without inbound traffic. While asleep, no runs or schedules execute.
- Scheduled runs (cron) do not fire during sleep. A run queued while asleep waits until the service wakes.
- Lease recovery still works after a restart. A connector step in flight is sent to `needs_review`, never retried automatically.

There is no reliable always-on guarantee on the free plan. Do not rely on this service for time-critical scheduled runs; use a paid background worker for continuous execution.

## Required environment variables
Same as `render.yaml`. `PORT` is supplied by Render and must not be set by hand.
