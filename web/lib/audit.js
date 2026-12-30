import { pool } from "./db";
export async function audit(actorId, action, target, detail = null) {
  await pool.query(`INSERT INTO audit_log (actor_id, action, target, detail) VALUES ($1, $2, $3, $4)`,
    [actorId, action, target, detail ? JSON.stringify(detail) : null]);
}
