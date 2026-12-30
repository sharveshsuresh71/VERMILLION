# Running the worker on Render's free plan

Use `render.free.yaml` (Web Service, plan `free`). The paid `render.yaml` (background worker) is unchanged.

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

## Keep it awake (optional, free)
Point an external uptime monitor at `https://<service>.onrender.com/health` every 5–10 minutes.
This is a setup step in your own account.

## Required environment variables
Same as `render.yaml`. `PORT` is supplied by Render and must not be set by hand.
