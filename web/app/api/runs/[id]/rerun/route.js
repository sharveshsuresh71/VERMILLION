import { pool } from "@/lib/db";
import { requireRole } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { runForUser } from "@/lib/scope";
export const runtime = "nodejs";

// Rerun creates a NEW run in the same team. Gated steps need fresh approval; already-sent effects are not resent.
export async function POST(req, { params }) {
  const auth = await requireRole(req, "operator");
  if (auth.error) return auth.error;
  const { id } = await params;
  const access = await runForUser(auth.user, id);
  if (access.missing) return Response.json({ error: "unknown run" }, { status: 404 });
  const newId = crypto.randomUUID();
  await pool.query(`INSERT INTO runs (id, recording_id, inputs, started_by) VALUES ($1, $2, $3, $4)`,
    [newId, access.run.recording_id, access.run.inputs, auth.user.id]);
  await audit(auth.user.id, "run.rerun", newId, { from: id });
  return Response.json({ id: newId });
}
