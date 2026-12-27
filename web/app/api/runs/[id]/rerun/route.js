import { pool } from "@/lib/db";

// Rerun: clones a finished run's recording and inputs into a new queued run.
export async function POST(_req, { params }) {
  const { id } = await params;
  const { rows } = await pool.query(`SELECT recording_id, inputs FROM runs WHERE id = $1`, [id]);
  if (!rows[0]) return Response.json({ error: "unknown run" }, { status: 404 });
  const newId = crypto.randomUUID();
  await pool.query(`INSERT INTO runs (id, recording_id, inputs) VALUES ($1, $2, $3)`, [newId, rows[0].recording_id, rows[0].inputs]);
  return Response.json({ id: newId });
}
