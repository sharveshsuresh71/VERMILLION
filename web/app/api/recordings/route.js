import { pool } from "@/lib/db";

// POST: save a recording (steps captured from the walkthrough) and queue planning.
export async function POST(req) {
  const { title, steps } = await req.json();
  if (!title || !Array.isArray(steps) || steps.length === 0) {
    return Response.json({ error: "title and at least one step are required" }, { status: 400 });
  }
  const id = crypto.randomUUID();
  await pool.query(`INSERT INTO recordings (id, title, steps) VALUES ($1, $2, $3)`, [id, title, JSON.stringify(steps)]);
  return Response.json({ id });
}

export async function GET() {
  const { rows } = await pool.query(`SELECT id, title, status, created_at FROM recordings ORDER BY created_at DESC LIMIT 50`);
  return Response.json(rows);
}
