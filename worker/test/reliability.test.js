// Database tests for Phase 1: claiming, leases, recovery, ledger, schedules. Needs DATABASE_URL (migrated).
import test, { after } from "node:test";
import assert from "node:assert";
import { pool, claimOne, recoverStale, log, LeaseLostError, fireSchedules, WORKER_ID } from "../index.js";
import { claimEffect, settleEffect } from "../ledger.js";
import { UnknownOutcomeError } from "../errors.js";

const skip = !process.env.DATABASE_URL;
after(() => pool.end());

async function seedRecording() {
  const id = crypto.randomUUID();
  await pool.query(`INSERT INTO recordings (id, title, steps, status, plan) VALUES ($1, 'rel', '[]', 'planned', '{"steps":[],"inputs":[],"checks":[]}')`, [id]);
  return id;
}
async function seedRun(recId, extra = "") {
  const id = crypto.randomUUID();
  await pool.query(`INSERT INTO runs (id, recording_id, inputs, status) VALUES ($1, $2, '{}', 'queued')`, [id, recId]);
  if (extra) await pool.query(`UPDATE runs SET ${extra} WHERE id = $1`, [id]);
  return id;
}

test("two concurrent claims never receive the same run", { skip }, async () => {
  const rec = await seedRecording();
  await seedRun(rec); await seedRun(rec);
  const [x, y] = await Promise.all([claimOne(), claimOne()]);
  assert.ok(x && y, "both claims should succeed");
  assert.notEqual(x.id, y.id);
  assert.equal(x.lease_owner, WORKER_ID);
  await pool.query(`UPDATE runs SET status = 'done', lease_owner = NULL WHERE id = ANY($1)`, [[x.id, y.id]]);
});

test("a run whose lease expired is recovered to queued and resumes", { skip }, async () => {
  const rec = await seedRecording();
  const id = await seedRun(rec, `status='running', lease_owner='dead-worker', lease_expires_at = now() - interval '1 minute', current_step_index = 2`);
  const recovered = await recoverStale();
  assert.ok(recovered.some(r => r.id === id && r.status === "queued"));
  const { rows: [run] } = await pool.query(`SELECT status, current_step_index, lease_owner FROM runs WHERE id = $1`, [id]);
  assert.equal(run.status, "queued");
  assert.equal(run.current_step_index, 2);
  assert.equal(run.lease_owner, null);
});

test("a run that died mid connector send goes to needs_review, not an automatic retry", { skip }, async () => {
  const rec = await seedRecording();
  const inFlight = JSON.stringify({ stepId: "s2", key: `${rec}:s2:abc`, connector: true, startedAt: new Date().toISOString() });
  const id = await seedRun(rec, `status='running', lease_owner='dead', lease_expires_at = now() - interval '1 minute', in_flight = '${inFlight}'::jsonb`);
  await recoverStale();
  const { rows: [run] } = await pool.query(`SELECT status, pending_approval FROM runs WHERE id = $1`, [id]);
  assert.equal(run.status, "needs_review");
  assert.equal(run.pending_approval.stepId, "s2");
});

test("a dead worker's run is recovered exactly once even if two sweeps overlap", { skip }, async () => {
  const rec = await seedRecording();
  const id = await seedRun(rec, `status='running', lease_owner='dead', lease_expires_at = now() - interval '1 minute'`);
  await Promise.all([recoverStale(), recoverStale()]);
  const { rows: [run] } = await pool.query(`SELECT status, run_log FROM runs WHERE id = $1`, [id]);
  assert.equal(run.status, "queued");
  assert.equal(run.run_log.filter(e => e.step === "recovery").length, 1);
});

test("a worker that lost its lease cannot write to the run", { skip }, async () => {
  const rec = await seedRecording();
  const id = await seedRun(rec, `status='running', lease_owner='someone-else', lease_expires_at = now() + interval '1 minute'`);
  await assert.rejects(log(id, { step: "x", status: "ok" }), LeaseLostError);
});

test("effect ledger: a sent effect is never claimed again; an in-doubt one blocks retry", { skip }, async () => {
  const rec = await seedRecording();
  const runId = await seedRun(rec);
  const key = `${rec}:s9:${crypto.randomUUID()}`;
  assert.equal(await claimEffect(pool, { key, runId, stepId: "s9" }), "proceed");
  await settleEffect(pool, key, "sent", "ok");
  assert.equal(await claimEffect(pool, { key, runId, stepId: "s9" }), "already-sent");

  const doubt = `${rec}:s8:${crypto.randomUUID()}`;
  await claimEffect(pool, { key: doubt, runId, stepId: "s8" });        // started, never settled
  await assert.rejects(claimEffect(pool, { key: doubt, runId, stepId: "s8" }), UnknownOutcomeError);
  await settleEffect(pool, doubt, "unknown", "timed out");
  await assert.rejects(claimEffect(pool, { key: doubt, runId, stepId: "s8" }), UnknownOutcomeError);
});

test("a definite failure clears the effect so the step can be retried", { skip }, async () => {
  const rec = await seedRecording();
  const runId = await seedRun(rec);
  const key = `${rec}:s1:${crypto.randomUUID()}`;
  await claimEffect(pool, { key, runId, stepId: "s1" });
  await settleEffect(pool, key, "failed");
  assert.equal(await claimEffect(pool, { key, runId, stepId: "s1" }), "proceed");
});

test("a schedule slot fires once, even when polled again in the same minute or raced", { skip }, async () => {
  const rec = await seedRecording();
  await pool.query(`INSERT INTO schedules (id, recording_id, cron) VALUES ($1, $2, '17 9 * * *')`, [crypto.randomUUID(), rec]);
  const count = async () => Number((await pool.query(`SELECT count(*) FROM runs WHERE recording_id = $1`, [rec])).rows[0].count);
  const at = (s) => new Date(2026, 11, 28, 9, 17, s);
  await Promise.all([fireSchedules(at(0)), fireSchedules(at(0)), fireSchedules(at(0))]);
  assert.equal(await count(), 1);
  await fireSchedules(at(56));                              // the old 55-second window let this fire again
  assert.equal(await count(), 1);
});
