import { pool } from "@/lib/db";
import { requireRole } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { recordingForUser, teamIdsFor } from "@/lib/scope";
export const runtime = "nodejs";

// POST: schedule a planned recording (admin). GET: list schedules (viewer).
export async function POST(req) {
  const auth = await requireRole(req, "admin");
  if (auth.error) return auth.error;
  const { recordingId, cron, inputs = {} } = await req.json();
  if (!/^(\d{1,2}|\*) (\d{1,2}|\*) \* \* (\d|\*)$/.test(cron || "")) {
    return Response.json({ error: "cron must look like '0 8 * * 1' (min hour * * weekday)" }, { status: 400 });
  }
  const rec = await recordingForUser(auth.user, recordingId);
  if (!rec) return Response.json({ error: "unknown recording" }, { status: 404 });
  if (rec.status !== "planned") return Response.json({ error: "recording is not planned" }, { status: 409 });
  const id = crypto.randomUUID();
  await pool.query(`INSERT INTO schedules (id, recording_id, cron, inputs, owner_id) VALUES ($1, $2, $3, $4, $5)`,
    [id, recordingId, cron, JSON.stringify(inputs), auth.user.id]);
  await audit(auth.user.id, "schedule.create", id, { recordingId, cron });
  return Response.json({ id });
}

export async function GET(req) {
  const auth = await requireRole(req, "viewer");
  if (auth.error) return auth.error;
  const ids = await teamIdsFor(auth.user);
  const { rows } = await pool.query(`SELECT s.id, s.cron, s.last_run_at, r.title FROM schedules s JOIN recordings r ON r.id = s.recording_id WHERE r.team_id = ANY($1::uuid[])`, [ids]);
  return Response.json(rows);
}
