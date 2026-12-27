import { pool } from "@/lib/db";

// POST: start a run for a planned recording. GET: list recent runs.
export async function POST(req) {
  const { recordingId, inputs = {} } = await req.json();
  const { rows } = await pool.query(`SELECT status FROM recordings WHERE id = $1`, [recordingId]);
  if (!rows[0]) return Response.json({ error: "unknown recording" }, { status: 404 });
  if (rows[0].status === "recorded") return Response.json({ error: "plan not ready yet" }, { status: 409 });
  const id = crypto.randomUUID();
  await pool.query(`INSERT INTO runs (id, recording_id, inputs) VALUES ($1, $2, $3)`, [id, recordingId, JSON.stringify(inputs)]);
  return Response.json({ id });
}

export async function GET() {
  const { rows } = await pool.query(`SELECT id, recording_id, status, updated_at FROM runs ORDER BY created_at DESC LIMIT 50`);
  return Response.json(rows);
}
