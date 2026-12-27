import { pool } from "@/lib/db";

// Human approval gate: records approval so the worker can continue past mutating steps.
export async function POST(_req, { params }) {
  const { id } = await params;
  const entry = JSON.stringify([{ ts: new Date().toISOString(), step: "approval", status: "approved", detail: "approved by user" }]);
  await pool.query(
    `UPDATE runs SET run_log = run_log || $2::jsonb, status = 'queued', updated_at = now() WHERE id = $1 AND status = 'awaiting_approval'`,
    [id, entry],
  );
  return Response.json({ ok: true });
}
