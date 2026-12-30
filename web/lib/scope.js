import { pool } from "./db";

// Team scoping. Admins see every team; everyone else sees the teams they belong to.
export async function teamIdsFor(user) {
  const sql = user.role === "admin"
    ? `SELECT id FROM teams`
    : `SELECT team_id AS id FROM team_members WHERE user_id = $1`;
  const { rows } = await pool.query(sql, user.role === "admin" ? [] : [user.id]);
  return rows.map(r => r.id);
}

export async function canUseTeam(user, teamId) {
  if (!teamId) return false;
  const ids = await teamIdsFor(user);
  return ids.includes(teamId);
}

// Returns { run } or { missing: true }. A run outside the caller's teams looks the same as a missing one.
export async function runForUser(user, runId) {
  const ids = await teamIdsFor(user);
  const { rows: [run] } = await pool.query(
    `SELECT r.*, rec.team_id, rec.title FROM runs r JOIN recordings rec ON rec.id = r.recording_id
     WHERE r.id = $1 AND rec.team_id = ANY($2::uuid[])`, [runId, ids]);
  return run ? { run } : { missing: true };
}

export async function recordingForUser(user, recId) {
  const ids = await teamIdsFor(user);
  const { rows: [rec] } = await pool.query(
    `SELECT * FROM recordings WHERE id = $1 AND team_id = ANY($2::uuid[])`, [recId, ids]);
  return rec ?? null;
}
