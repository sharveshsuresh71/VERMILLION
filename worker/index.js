import pg from "pg";
import os from "node:os";
import { randomUUID } from "node:crypto";
import { buildPlan } from "./plan.js";
import { runSteps } from "./runner.js";
import { perform, loadRegistry } from "./connectors.js";
import { cronDue } from "./cron.js";
import { claimEffect, settleEffect } from "./ledger.js";
import { isConnectorTarget, requiresApproval } from "./policy.js";
import { BrowserSession } from "./browser.js";
import { putObject, getObject } from "./storage.js";
import { dispatchPending } from "./notify.js";
import { createHealthServer, health, markTick } from "./health.js";
import { mkdtemp, writeFile } from "node:fs/promises";
import path from "node:path";

// Test-only switch for the end-to-end suite. Refused in production so it can never relax checks there.
const TEST_LOCAL = process.env.VERMILION_TEST_LOCAL === "1";
if (TEST_LOCAL && process.env.NODE_ENV === "production") {
  throw new Error("VERMILION_TEST_LOCAL must never be set in production");
}

const BROWSER_ENABLED = process.env.BROWSER_ENABLED === "1";
const ALLOWED_BROWSER_HOSTS = (process.env.BROWSER_ALLOWED_HOSTS || "").split(",").map(h => h.trim()).filter(Boolean);

// Neon requires TLS. Set PGSSL=disable only for a local Postgres.
const ssl = process.env.PGSSL === "disable" ? false : { rejectUnauthorized: true };
export const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, ssl, max: 4 });

const POLL_MS = Number(process.env.POLL_MS || 3000);
const LEASE_SECONDS = Number(process.env.LEASE_SECONDS || 60);
const HEARTBEAT_MS = Number(process.env.HEARTBEAT_MS || 15000);
const SHUTDOWN_GRACE_MS = Number(process.env.SHUTDOWN_GRACE_MS || 25000);

export const WORKER_ID = `${os.hostname()}:${process.pid}:${randomUUID().slice(0, 8)}`;

export class LeaseLostError extends Error {
  constructor(runId) { super(`lease on run ${runId} was lost; another worker owns it`); this.code = "LEASE_LOST"; }
}

let stopping = false;
let registry = null;
export function getRegistry() {
  registry ??= loadRegistry();
  return registry;
}

// Every write to a run is fenced: it applies only while this worker still holds the lease.
async function fenced(runId, sql, params) {
  const { rowCount } = await pool.query(sql, [runId, WORKER_ID, ...params]);
  if (rowCount === 0) throw new LeaseLostError(runId);
}

export async function log(runId, entry) {
  await fenced(runId,
    `UPDATE runs SET run_log = run_log || $3::jsonb, updated_at = now() WHERE id = $1 AND lease_owner = $2`,
    [JSON.stringify([{ ts: new Date().toISOString(), ...entry }])]);
}

// 1) Planning. Recordings are claimed with SKIP LOCKED so two workers never plan the same one.
export async function planPending() {
  const { rows } = await pool.query(`
    UPDATE recordings SET status = 'planning', claimed_at = now()
    WHERE id IN (SELECT id FROM recordings WHERE status = 'recorded' ORDER BY created_at LIMIT 5 FOR UPDATE SKIP LOCKED)
    RETURNING *`);
  for (const rec of rows) {
    try {
      const plan = await buildPlan(rec, { registry: getRegistry() });
      await pool.query(`UPDATE recordings SET plan = $2, status = 'planned' WHERE id = $1`, [rec.id, plan]);
    } catch (e) {
      await pool.query(`UPDATE recordings SET status = 'invalid', plan = $2 WHERE id = $1`, [rec.id, { error: e.message }]);
    }
  }
  return rows.length;
}

export async function loadApprovals(runId) {
  const { rows } = await pool.query(`SELECT step_id, payload_hash FROM approvals WHERE run_id = $1`, [runId]);
  return new Map(rows.map(r => [r.step_id, r.payload_hash]));
}

// 2) Claiming. One run at a time, atomically, with a lease that a heartbeat keeps alive.
export async function claimOne() {
  const { rows } = await pool.query(`
    WITH picked AS (
      SELECT id FROM runs WHERE status = 'queued' ORDER BY created_at LIMIT 1 FOR UPDATE SKIP LOCKED
    )
    UPDATE runs r SET status = 'running', lease_owner = $1,
      lease_expires_at = now() + make_interval(secs => $2), updated_at = now()
    FROM picked WHERE r.id = picked.id
    RETURNING r.*`, [WORKER_ID, LEASE_SECONDS]);
  return rows[0] ?? null;
}

function startHeartbeat(runId) {
  const state = { lost: false };
  const timer = setInterval(async () => {
    try {
      const { rowCount } = await pool.query(
        `UPDATE runs SET lease_expires_at = now() + make_interval(secs => $3)
         WHERE id = $1 AND lease_owner = $2 AND status = 'running'`, [runId, WORKER_ID, LEASE_SECONDS]);
      if (rowCount === 0) state.lost = true;
    } catch {
      // Transient database error: the next beat retries. If beats keep failing, the lease expires
      // and another worker recovers the run, which fences this worker out.
    }
  }, HEARTBEAT_MS);
  timer.unref?.();
  return { state, stop: () => clearInterval(timer) };
}

// 3) Stale recovery. A run whose lease expired was abandoned by a crashed worker.
//    - If a connector step was in flight, its outcome is unknown: the run goes to needs_review.
//    - Otherwise it is safe to resume from its cursor.
export async function recoverStale() {
  await pool.query(`UPDATE recordings SET status = 'recorded', claimed_at = NULL
                    WHERE status = 'planning' AND claimed_at < now() - interval '5 minutes'`);
  const { rows } = await pool.query(`
    UPDATE runs SET
      status = CASE WHEN in_flight IS NOT NULL AND (in_flight->>'connector')::boolean THEN 'needs_review' ELSE 'queued' END,
      pending_approval = CASE WHEN in_flight IS NOT NULL AND (in_flight->>'connector')::boolean
        THEN jsonb_build_object('stepId', in_flight->>'stepId', 'reason', 'the worker stopped while this step was in flight')
        ELSE pending_approval END,
      in_flight = CASE WHEN in_flight IS NOT NULL AND (in_flight->>'connector')::boolean THEN in_flight ELSE NULL END,
      lease_owner = NULL, lease_expires_at = NULL, updated_at = now(),
      run_log = run_log || jsonb_build_array(jsonb_build_object(
        'ts', to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'),
        'step', 'recovery', 'status', 'info', 'detail', 'lease expired; run recovered'))
    WHERE status = 'running' AND (lease_expires_at < now() OR lease_expires_at IS NULL)
    RETURNING id, status`);
  return rows;
}

// Connector steps and gated browser steps (submit, pay, ...) are "external": they go through the
// effect ledger and are marked in flight, so a crash mid-send is reported, never silently retried.
// Non-gated browser steps (open, fill, expect) are safe to repeat and skip the ledger.
async function performStep(run, step, value, ctx, session) {
  const isConnector = isConnectorTarget(step.target);
  const external = isConnector || requiresApproval(step);
  const executeOnce = () => isConnector
    ? perform(step, value, { ...ctx, registry: getRegistry() })
    : runBrowserStep(run, step, value, session);

  if (!external) return executeOnce();

  const key = ctx.idempotencyKey;
  await fenced(run.id,
    `UPDATE runs SET in_flight = $3::jsonb WHERE id = $1 AND lease_owner = $2`,
    [JSON.stringify({ stepId: step.id, key, connector: true, startedAt: new Date().toISOString() })]);
  // Throws UnknownOutcomeError if an earlier attempt is still in doubt.
  const outcome = await claimEffect(pool, { key, runId: run.id, stepId: step.id });
  if (outcome === "already-sent") {
    return { status: "deduplicated", detail: "already sent in an earlier run; not sent again" };
  }
  try {
    const result = await executeOnce();
    await settleEffect(pool, key, "sent", result.detail);
    return result;
  } catch (e) {
    // A definite rejection (nothing applied) clears the effect so a retry is allowed.
    // An unknown outcome, or any error after the request may have left, stays in doubt.
    if (e.code === "REJECTED") await settleEffect(pool, key, "failed");
    else if (e.code === "UNKNOWN_OUTCOME") await settleEffect(pool, key, "unknown", e.message);
    else await settleEffect(pool, key, "failed");
    throw e;
  }
}

// Uploads need the file's bytes on local disk for this step only.
async function withFileFor(step, value, session, fn) {
  if (step.action !== "upload") return fn();
  const { rows: [file] } = await pool.query(`SELECT name, storage_key FROM files WHERE id = $1`, [value]);
  if (!file) throw new Error(`upload refers to an unknown file`);
  // The browser reads an attached file from disk when the form is submitted, so the copy must
  // live until the session ends. It is removed in session.close(), never earlier.
  const dir = await mkdtemp(path.join(os.tmpdir(), "vupload-"));
  session.tempDirs.push(dir);
  const local = path.join(dir, path.basename(file.name).replace(/[^A-Za-z0-9._-]/g, "_"));
  await writeFile(local, await getObject(file.storage_key));
  session.uploadPath = local;
  try {
    return await fn();
  } finally {
    session.uploadPath = null;
  }
}

async function runBrowserStep(run, step, value, session) {
  if (!session) return perform(step, value, { registry: getRegistry() });   // browser runtime off: dry-run
  const onShot = async (png) => {
    const key = `screens/${run.id}/${step.id}-${Date.now()}.png`;
    await putObject(key, png, "image/png");
    await pool.query(`INSERT INTO screenshots (run_id, step_id, storage_key) VALUES ($1, $2, $3)`, [run.id, step.id, key]);
  };
  return withFileFor(step, value, session, () => session.perform(step, value, onShot));
}

// A resumed run starts in a fresh browser. Rebuild the page the way it was: reopen the last page,
// then replay the non-gated steps and uploads after it. Gated steps are never replayed, because
// they already happened and their effects are in the ledger.
async function replayBrowser(run, steps, inputs, startIndex, session) {
  let from = 0;
  for (let i = startIndex - 1; i >= 0; i--) {
    if (steps[i].action === "open") { from = i; break; }
  }
  for (let i = from; i < startIndex; i++) {
    const s = steps[i];
    if (isConnectorTarget(s.target)) continue;
    if (requiresApproval(s) && s.action !== "upload") continue;
    const value = s.input ? inputs[s.input] : s.value;
    await withFileFor(s, value, session, () => session.perform(s, value, null));
  }
}

// Writes an outbox row. Its message names the step and target, never the values being submitted.
async function notifyPending(run, result) {
  const { rows: [r] } = await pool.query(`SELECT title FROM recordings WHERE id = $1`, [run.recording_id]);
  const what = result.status === "needs_review"
    ? "has a step whose outcome is unknown and needs review"
    : `needs approval before ${result.pending.action} on ${result.pending.target}`;
  await pool.query(`INSERT INTO notifications (run_id, kind, message) VALUES ($1, $2, $3)`,
    [run.id, result.status, `Run "${r?.title ?? run.id.slice(0, 8)}" ${what}.`]);
}

async function finish(runId, status, cursor, pending = null) {
  await fenced(runId,
    `UPDATE runs SET status = $3, current_step_index = $4, pending_approval = $5::jsonb,
       in_flight = CASE WHEN $3 = 'needs_review' THEN in_flight ELSE NULL END,
       lease_owner = NULL, lease_expires_at = NULL, updated_at = now()
     WHERE id = $1 AND lease_owner = $2`,
    [status, cursor, pending ? JSON.stringify(pending) : null]);
}

async function processRun(run) {
  const hb = startHeartbeat(run.id);
  let session = null;
  try {
    const { rows: [rec] } = await pool.query(`SELECT plan FROM recordings WHERE id = $1`, [run.recording_id]);
    if (!rec?.plan?.steps) throw new Error("recording has no usable plan");
    const steps = rec.plan.steps;
    const needsBrowser = BROWSER_ENABLED && steps.some(s => !isConnectorTarget(s.target));
    session = needsBrowser ? new BrowserSession({ allowedHosts: ALLOWED_BROWSER_HOSTS, allowInsecureForTests: TEST_LOCAL }) : null;
    if (session) {
      await session.start();
      await replayBrowser(run, steps, run.inputs, run.current_step_index, session);
    }
    const result = await runSteps(steps, run.inputs, {
      scope: run.recording_id,
      runId: run.id,
      startIndex: run.current_step_index,
      approvals: await loadApprovals(run.id),
      perform: (step, value, ctx) => performStep(run, step, value, ctx, session),
      onLog: entry => log(run.id, entry),
      onProgress: idx => fenced(run.id,
        `UPDATE runs SET current_step_index = $3, in_flight = NULL WHERE id = $1 AND lease_owner = $2`, [idx]),
      shouldStop: () => stopping || hb.state.lost,
    });
    if (hb.state.lost) throw new LeaseLostError(run.id);
    const statusFor = {
      done: "done", failed: "failed", awaiting_approval: "awaiting_approval",
      needs_review: "needs_review", interrupted: "queued",
    };
    await finish(run.id, statusFor[result.status], result.cursor, result.pending ?? null);
    if (result.status === "awaiting_approval" || result.status === "needs_review") {
      await notifyPending(run, result);
    }
  } catch (e) {
    if (e.code === "LEASE_LOST") {
      console.warn(e.message);                 // another worker now owns this run; do not write
      return;
    }
    console.error("run failed", run.id, e.message);
    await log(run.id, { step: "error", status: "failed", detail: e.message }).catch(() => {});
    await pool.query(`UPDATE runs SET status = 'failed', lease_owner = NULL, lease_expires_at = NULL
                       WHERE id = $1 AND lease_owner = $2`, [run.id, WORKER_ID]);
  } finally {
    hb.stop();
    await session?.close();
  }
}

export async function executeQueued(limit = Infinity) {
  let processed = 0;
  while (processed < limit && !stopping) {
    const run = await claimOne();
    if (!run) break;
    await processRun(run);
    processed++;
  }
  return processed;
}

// 4) Scheduled runs. A slot fires at most once: the schedule row is locked while we decide,
//    and a slot is never fired twice even if polls or workers overlap.
export async function fireSchedules(now = new Date()) {
  const client = await pool.connect();
  let fired = 0;
  try {
    await client.query("BEGIN");
    const { rows } = await client.query(
      `SELECT s.*, rec.status AS rec_status FROM schedules s JOIN recordings rec ON rec.id = s.recording_id
       FOR UPDATE OF s SKIP LOCKED`);
    const slot = new Date(now); slot.setSeconds(0, 0);
    for (const s of rows) {
      if (!cronDue(s.cron, now) || s.rec_status !== "planned") continue;
      if (s.last_run_at) {
        const last = new Date(s.last_run_at); last.setSeconds(0, 0);
        if (last.getTime() === slot.getTime()) continue;     // this minute already fired
      }
      await client.query(`INSERT INTO runs (id, recording_id, inputs, started_by) VALUES ($1, $2, $3, $4)`,
        [randomUUID(), s.recording_id, s.inputs, s.owner_id]);
      await client.query(`UPDATE schedules SET last_run_at = $2 WHERE id = $1`, [s.id, slot]);
      fired++;
    }
    await client.query("COMMIT");
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  } finally {
    client.release();
  }
  return fired;
}

// Main loop. Stops taking new work once `stopping` is set; the current step finishes, then the run is released.
let resolveIdle;
const idle = new Promise(r => (resolveIdle = r));

async function tick() {
  if (stopping) return resolveIdle();
  markTick();
  try {
    await recoverStale();
    await planPending();
    await fireSchedules(new Date());
    await executeQueued();
    await dispatchPending(pool);
  } catch (e) {
    console.error("tick error", e.message);
  }
  if (stopping) return resolveIdle();
  setTimeout(tick, POLL_MS);
}

export function requestStop() { stopping = true; }

let httpServer = null;
async function shutdown() {
  console.log("SIGTERM: finishing the current step, then releasing work");
  requestStop();
  health.stopping = true;
  httpServer?.close();
  const forced = setTimeout(() => { console.error("shutdown grace expired"); process.exit(1); }, SHUTDOWN_GRACE_MS);
  forced.unref?.();
  await idle;
  await pool.end();
  process.exit(0);
}

if (process.env.VERMILION_NO_START !== "1" && process.argv[1]?.endsWith("index.js")) {
  console.log(`vermilion worker started (${WORKER_ID})`);
  process.on("SIGTERM", shutdown);
  process.on("SIGINT", shutdown);
  // Only when the platform sets PORT (Render Web Service). Background workers leave it unset.
  if (process.env.PORT) {
    httpServer = await createHealthServer({ port: Number(process.env.PORT), pool, staleMs: HEARTBEAT_MS * 8 });
    console.log(`health endpoints on :${process.env.PORT}`);
  }
  tick();
}
