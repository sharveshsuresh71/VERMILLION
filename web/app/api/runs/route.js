import { pool } from "@/lib/db";
import { requireRole } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { recordingForUser, teamIdsFor } from "@/lib/scope";
export const runtime = "nodejs";

// POST: start a run for a planned recording in your team (operator). GET: recent runs in your teams (viewer).
export async function POST(req) {
  const auth = await requireRole(req, "operator");
  if (auth.error) return auth.error;
  const { recordingId, inputs = {} } = await req.json().catch(() => ({}));
  const rec = await recordingForUser(auth.user, recordingId);
  if (!rec) return Response.json({ error: "unknown recording" }, { status: 404 });
  if (rec.status !== "planned") return Response.json({ error: "recording is not planned" }, { status: 409 });
  const id = crypto.randomUUID();
  await pool.query(`INSERT INTO runs (id, recording_id, inputs, started_by) VALUES ($1, $2, $3, $4)`,
    [id, recordingId, JSON.stringify(inputs), auth.user.id]);
  await audit(auth.user.id, "run.start", id, { recordingId });
  return Response.json({ id });
}

export async function GET(req) {
  const auth = await requireRole(req, "viewer");
  if (auth.error) return auth.error;
  const ids = await teamIdsFor(auth.user);
  const { rows } = await pool.query(
    `SELECT r.id, r.recording_id, r.status, r.updated_at FROM runs r JOIN recordings rec ON rec.id = r.recording_id
     WHERE rec.team_id = ANY($1::uuid[]) ORDER BY r.created_at DESC LIMIT 50`, [ids]);
  return Response.json(rows);
}
