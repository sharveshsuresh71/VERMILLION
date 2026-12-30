// Ledger of external effects. Prevents a second send of a step that already succeeded,
// and blocks a retry while a previous attempt is in doubt.
import { UnknownOutcomeError } from "./errors.js";

// Returns "proceed" (we claimed the key), or "already-sent". Throws if the key is in doubt.
export async function claimEffect(db, { key, runId, stepId }) {
  const ins = await db.query(
    `INSERT INTO effects (key, run_id, step_id, status) VALUES ($1, $2, $3, 'started')
     ON CONFLICT (key) DO NOTHING`, [key, runId, stepId]);
  if (ins.rowCount === 1) return "proceed";
  const { rows: [row] } = await db.query(`SELECT status FROM effects WHERE key = $1`, [key]);
  if (row.status === "sent") return "already-sent";
  throw new UnknownOutcomeError(`effect ${stepId} is ${row.status}: needs a person to check the target before it is retried`);
}

export async function settleEffect(db, key, status, detail) {
  if (status === "failed") {
    await db.query(`DELETE FROM effects WHERE key = $1`, [key]);      // definite rejection: retry allowed
    return;
  }
  await db.query(`UPDATE effects SET status = $2, detail = $3, updated_at = now() WHERE key = $1`, [key, status, detail ?? null]);
}
