// Needs DATABASE_URL pointing at a migrated database (npm run migrate). Skipped otherwise.
import test, { after } from "node:test";
import assert from "node:assert";
import { pool, planPending, executeQueued, fireSchedules } from "../index.js";
import { payloadHash } from "../policy.js";

const skip = !process.env.DATABASE_URL;
after(() => pool.end());

test("end to end: plan, pause at gated step, per-step approval, resume, complete", { skip }, async () => {
  const recId = crypto.randomUUID();
  const steps = [
    { action: "open", target: "portal.uni.edu", value: null },
    { action: "fill", target: "portal.uni.edu/#name", value: "{{student_name}}" },
    { action: "submit", target: "#apply", value: null },
  ];
  await pool.query(`INSERT INTO recordings (id, title, steps) VALUES ($1, 'it test', $2)`, [recId, JSON.stringify(steps)]);
  await planPending();
  const { rows: [rec] } = await pool.query(`SELECT status FROM recordings WHERE id = $1`, [recId]);
  assert.equal(rec.status, "planned");

  const runId = crypto.randomUUID();
  await pool.query(`INSERT INTO runs (id, recording_id, inputs) VALUES ($1, $2, $3)`, [runId, recId, JSON.stringify({ student_name: "Asha" })]);
  await executeQueued();
  let { rows: [run] } = await pool.query(`SELECT status, current_step_index, pending_approval FROM runs WHERE id = $1`, [runId]);
  assert.equal(run.status, "awaiting_approval");
  assert.equal(run.current_step_index, 2);
  assert.equal(run.pending_approval.stepId, "s3");

  const { stepId, payloadHash: hash } = run.pending_approval;
  assert.equal(hash, payloadHash(stepId, "submit", "#apply", null));
  const { rows: [approver] } = await pool.query(`INSERT INTO users (email, role) VALUES ($1, 'approver') RETURNING id`, [`it-${runId}@test.local`]);
  await pool.query(`INSERT INTO approvals (run_id, step_id, payload_hash, approved_by) VALUES ($1, $2, $3, $4)`, [runId, stepId, hash, approver.id]);
  await pool.query(`UPDATE runs SET status = 'queued', pending_approval = NULL WHERE id = $1`, [runId]);
  await executeQueued();
  ({ rows: [run] } = await pool.query(`SELECT status, run_log FROM runs WHERE id = $1`, [runId]));
  assert.equal(run.status, "done");
  assert.ok(run.run_log.some(e => e.step === "done"));
});

test("schedule fires a run when cron matches", { skip }, async () => {
  const recId = crypto.randomUUID();
  await pool.query(`INSERT INTO recordings (id, title, steps, status) VALUES ($1, 'sched', '[]', 'planned')`, [recId]);
  await pool.query(`INSERT INTO schedules (id, recording_id, cron) VALUES ($1, $2, '30 9 * * *')`, [crypto.randomUUID(), recId]);
  const fired = await fireSchedules(new Date(2026, 11, 28, 9, 30));
  assert.ok(fired >= 1);
});
