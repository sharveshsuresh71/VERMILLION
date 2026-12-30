# Vermilion

Record a web workflow once, then run it on demand or on a schedule. Anything that changes state
(submit, delete, send, pay, upload, confirm) or calls an external connector waits for a named
person to approve the exact values shown.

## Layout

- `web/`: Next.js app, deployed to **Vercel**. Email/password sign-in, role-checked API routes, run pages.
- `worker/`: Node worker, deployed to **Render** as a background worker. Plans and executes runs.
- `db/`: baseline schema (`schema.sql`) and ordered migrations (`migrations/`), for **Neon** Postgres.

## Setup

1. **Database (Neon):** create a project, copy the connection string into `DATABASE_URL`.
2. **Migrate:** `cd worker && DATABASE_URL=... npm run migrate`. Safe to re-run.
3. **Create an account:** open `/login` and choose Create account. The first account becomes admin. Set `ALLOWED_EMAILS` to a comma-separated allowlist if you want to restrict signups.
4. **Vercel:** set the `web/` root directory and the environment variables from `.env.example`. `AUTH_SECRET` must be 32+ random characters (`openssl rand -base64 48`).
5. **Render:** deploy `render.free.yaml` for the free web-service worker, or `render.yaml` for a paid background worker. Set `DATABASE_URL`, `GEMINI_API_KEY`, `CONNECTORS`, and connector tokens. Set `STORAGE=neon` on both Render and Vercel.

## Roles

| Role | Can |
|---|---|
| viewer | see recordings, runs, schedules, dashboard |
| operator | create recordings, start and rerun runs |
| approver | approve a pending step (not a run they started, unless `ALLOW_SELF_APPROVAL=true`) |
| admin | create schedules, and everything above |

Roles are stored in the `users` table and read on every request.

## Safety rules

- Steps reference connectors by name. Raw URLs are rejected, tokens go only to allowlisted hosts, and redirects are refused.
- Approval is per step and bound to the exact payload (step id + action + target + value). Changing a value invalidates it.
- The planner cannot remove an approval gate. Its output must match the recording, and gates are recomputed in code.
- Dry-run steps are never counted as verified, so they do not count toward time saved.
- Every start, approval, and rerun is written to `audit_log`.

## Tests

- Worker unit and database tests: `cd worker && npm test` (database tests run when `DATABASE_URL` is set).
- Web: `cd web && npx next build`.

## Reliability

- Runs are claimed one at a time with `FOR UPDATE SKIP LOCKED`, under a lease that a heartbeat renews.
- A worker that stops responding loses its lease. Another worker recovers the run from its cursor.
- If a connector step was in flight when the worker died, the run goes to **needs review**. It is never retried automatically.
- Every external effect (connector call or gated browser step) is recorded in the effects ledger before it is sent. A step already sent is never sent again, even by a rerun.
- A timeout or 5xx is an **unknown** outcome. A 4xx is a definite rejection and can be retried.
- SIGTERM finishes the current step, then releases the run so it resumes at its cursor.
- Schedule slots fire once, even with several workers.

## Browser steps

Set `BROWSER_ENABLED=1` and `BROWSER_ALLOWED_HOSTS` on the worker. Browser actions: `open`, `fill`, `select`,
`click`, `expect`, and the gated `submit`, `pay`, `send`, `delete`, `confirm`. Every request the page makes is
checked against the allowlist. A screenshot is saved after each step and shown on the run page.
Gated browser steps are approved and ledgered like connector calls.

## Recorder

Load `recorder/` as an unpacked Chrome extension. Set your app's domain in `manifest.json`, create a token on the
Account page, and paste it into the extension popup. Passwords are never recorded; they become `{{placeholders}}`.

## Teams

Recordings, runs, schedules, screenshots, uploads and inbox items all belong to a team. People see only their
own teams. An action on another team's item returns 404, the same as a missing item. Admins can see every team.
First sign-in joins the Default team. Admins create teams and add members on the Teams page.

## Uploads

Upload a file to a team (PDF, PNG, JPG, CSV, TXT, DOCX, up to 10 MB). A run refers to it by id, and the bytes
never appear in plans, logs, or notifications. A browser `upload` step is gated like a submit.

## Notifications

When a run needs approval or review, the worker writes an outbox row. A dispatcher sends it to Slack
(`SLACK_WEBHOOK_URL`) and/or email (Resend). Messages name the step and target, never the values, and point to the
inbox. Failed sends retry up to five times.

## Storage

Screenshots and uploads are stored in Neon PostgreSQL (`STORAGE=neon`) in the `object_storage` table as BYTEA data. This removes the Cloudflare R2 requirement and keeps files persistent across Render restarts. Uploads are limited to 10 MB each by the API. Database storage is shared with your app data, so monitor your Neon storage quota. Use `STORAGE=fs` only for local development; Render's filesystem is ephemeral.

## AI planner

The optional planning-label step uses the Gemini API. Set `GEMINI_API_KEY` on Render and `VERMILLION_MODEL=gemini-helium` (or another model enabled for your API key). If Gemini is unavailable, the worker safely falls back to its deterministic planner; the LLM cannot change recorded actions or targets.

## Known limits

- A resumed run rebuilds the browser page by replaying earlier fills and uploads. Gated clicks are not replayed.
  Design flows so a submit is followed by steps that read the confirmation page.
- Browser uploads support a single file per step.
- The inbox is a page. Notifications are not interactive (no approve-from-Slack).
- Team roles are global per person (viewer, operator, approver, admin). There are no per-team roles yet.
