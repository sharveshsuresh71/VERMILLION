import pg from "pg";
import { buildPlan } from "./plan.js";
import { runSteps } from "./runner.js";
import { cronDue } from "./cron.js";

export const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
const POLL_MS = Number(process.env.POLL_MS || 3000);

export async function log(runId, entry) {
  await pool.query(
    `UPDATE runs SET run_log = run_log || $2::jsonb, updated_at = now() WHERE id = $1`,
    [runId, JSON.stringify([{ ts: new Date().toISOString(), ...entry }])],
  );
}

// 1) Planning: recordings without a plan get one.
export async function planPending() {
  const { rows } = await pool.query(`SELECT * FROM recordings WHERE status = 'recorded' LIMIT 5`);
  for (const rec of rows) {
    const plan = await buildPlan(rec);
    await pool.query(`UPDATE recordings SET plan = $2, status = 'planned' WHERE id = $1`, [rec.id, plan]);
  }
  return rows.length;
}

// 2) Execution: queued runs start; a run pauses at any mutating step until approved.
export async function executeQueued() {
  const { rows } = await pool.query(
    `SELECT r.*, rec.plan FROM runs r JOIN recordings rec ON rec.id = r.recording_id WHERE r.status = 'queued' LIMIT 5`,
  );
  for (const run of rows) {
    await pool.query(`UPDATE runs SET status = 'running' WHERE id = $1`, [run.id]);
    try {
      const outcome = await runSteps(run.plan.steps, run.inputs, {
        onLog: (entry) => log(run.id, entry),
        approved: await isApproved(run.id),
      });
      const status = outcome === "awaiting_approval" ? "awaiting_approval" : "done";
      await pool.query(`UPDATE runs SET status = $2 WHERE id = $1`, [run.id, status]);
    } catch (e) {
      await log(run.id, { step: "error", status: "failed", detail: e.message });
      await pool.query(`UPDATE runs SET status = 'failed' WHERE id = $1`, [run.id]);
    }
  }
  return rows.length;
}

export async function isApproved(runId) {
  const { rows } = await pool.query(`SELECT run_log FROM runs WHERE id = $1`, [runId]);
  return rows[0]?.run_log.some(e => e.step === "approval" && e.status === "approved") ?? false;
}

// 3) Scheduled runs: a schedule spawns a queued run when its cron matches this minute.
export async function fireSchedules(now = new Date()) {
  const { rows } = await pool.query(
    `SELECT * FROM schedules WHERE last_run_at IS NULL OR last_run_at < now() - interval '55 seconds'`,
  );
  let fired = 0;
  for (const s of rows) {
    if (!cronDue(s.cron, now)) continue;
    await pool.query(`INSERT INTO runs (id, recording_id, inputs) VALUES ($1, $2, $3)`,
      [crypto.randomUUID(), s.recording_id, s.inputs]);
    await pool.query(`UPDATE schedules SET last_run_at = now() WHERE id = $1`, [s.id]);
    fired++;
  }
  return fired;
}

async function tick() {
  try { await planPending(); await fireSchedules(); await executeQueued(); }
  catch (e) { console.error("tick error", e); }
  setTimeout(tick, POLL_MS);
}

if (process.env.VERMILION_NO_START !== "1" && process.argv[1]?.endsWith("index.js")) {
  console.log("vermilion worker started");
  tick();
}
