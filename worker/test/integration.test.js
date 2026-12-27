import test, { after } from "node:test";
import assert from "node:assert";
import { pool, planPending, executeQueued, fireSchedules } from "../index.js";

const skip = !process.env.DATABASE_URL;
after(() => pool.end());

test("end to end: plan, run pauses for approval, approve, complete", { skip }, async () => {
  const recId = crypto.randomUUID();
  const steps = [
    { action: "open", target: "portal.uni.edu", value: null },
    { action: "fill", target: "portal.uni.edu/#name", value: "{{student_name}}" },
    { action: "submit", target: "api:applications", value: null },
  ];
  await pool.query(`INSERT INTO recordings (id, title, steps) VALUES ($1, 'it test', $2)`, [recId, JSON.stringify(steps)]);
  await planPending();
  const { rows: [rec] } = await pool.query(`SELECT status FROM recordings WHERE id = $1`, [recId]);
  assert.equal(rec.status, "planned");

  const runId = crypto.randomUUID();
  await pool.query(`INSERT INTO runs (id, recording_id, inputs) VALUES ($1, $2, $3)`, [runId, recId, JSON.stringify({ student_name: "Asha" })]);
  await executeQueued();
  let { rows: [run] } = await pool.query(`SELECT status, run_log FROM runs WHERE id = $1`, [runId]);
  assert.equal(run.status, "awaiting_approval");

  await pool.query(
    `UPDATE runs SET run_log = run_log || $2::jsonb, status = 'queued' WHERE id = $1 AND status = 'awaiting_approval'`,
    [runId, JSON.stringify([{ ts: new Date().toISOString(), step: "approval", status: "approved" }])],
  );
  await executeQueued();
  ({ rows: [run] } = await pool.query(`SELECT status, run_log FROM runs WHERE id = $1`, [runId]));
  assert.equal(run.status, "done");
  assert.ok(run.run_log.some(e => e.step === "done"));
  assert.ok(run.run_log.every(e => e.ts));
});

test("schedule fires a run when cron matches", { skip }, async () => {
  const recId = crypto.randomUUID();
  await pool.query(`INSERT INTO recordings (id, title, steps, status) VALUES ($1, 'sched', '[]', 'planned')`, [recId]);
  await pool.query(`INSERT INTO schedules (id, recording_id, cron) VALUES ($1, $2, '30 9 * * *')`, [crypto.randomUUID(), recId]);
  const fired = await fireSchedules(new Date(2026, 11, 28, 9, 30));
  assert.ok(fired >= 1);
});
