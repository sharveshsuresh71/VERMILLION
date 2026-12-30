import { pool } from "@/lib/db";
import { requireRole } from "@/lib/auth";
import { runForUser } from "@/lib/scope";
import { getObject } from "@/lib/storage";
export const runtime = "nodejs";

// Screenshot for one step of a run (viewer, same team only). Served from object storage.
export async function GET(req, { params }) {
  const auth = await requireRole(req, "viewer");
  if (auth.error) return auth.error;
  const { id, stepId } = await params;
  const access = await runForUser(auth.user, id);
  if (access.missing) return Response.json({ error: "not found" }, { status: 404 });
  const { rows: [shot] } = await pool.query(
    `SELECT storage_key FROM screenshots WHERE run_id = $1 AND step_id = $2 ORDER BY id DESC LIMIT 1`, [id, stepId]);
  if (!shot?.storage_key) return Response.json({ error: "no screenshot" }, { status: 404 });
  const png = await getObject(shot.storage_key);
  return new Response(png, { headers: { "content-type": "image/png", "cache-control": "private, max-age=3600" } });
}
