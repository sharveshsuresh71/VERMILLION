import { pool } from "@/lib/db";

// Schedules: run a planned recording on a weekly cron (e.g. "0 8 * * 1").
export async function POST(req) {
  const { recordingId, cron, inputs = {} } = await req.json();
  if (!/^(\d{1,2}|\*) (\d{1,2}|\*) \* \* (\d|\*)$/.test(cron || "")) {
    return Response.json({ error: "cron must look like '0 8 * * 1' (min hour * * weekday)" }, { status: 400 });
  }
  const id = crypto.randomUUID();
  await pool.query(`INSERT INTO schedules (id, recording_id, cron, inputs) VALUES ($1, $2, $3, $4)`, [id, recordingId, cron, JSON.stringify(inputs)]);
  return Response.json({ id });
}

export async function GET() {
  const { rows } = await pool.query(`SELECT s.id, s.cron, s.last_run_at, r.title FROM schedules s JOIN recordings r ON r.id = s.recording_id`);
  return Response.json(rows);
}
