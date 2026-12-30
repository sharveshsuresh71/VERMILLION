import { pool } from "@/lib/db";
import { requireRole } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { runForUser } from "@/lib/scope";
export const runtime = "nodejs";

// Approves ONE pending step. The approver must name the step and the payload hash they reviewed;
// if the hash doesn't match what the run is waiting on, the approval is refused.
// Approver must differ from the person who started the run unless ALLOW_SELF_APPROVAL=true.
export async function POST(req, { params }) {
  const auth = await requireRole(req, "approver");
  if (auth.error) return auth.error;
  const { id } = await params;
  const access = await runForUser(auth.user, id);
  if (access.missing) return Response.json({ error: "unknown run" }, { status: 404 });
  const { stepId, payloadHash } = await req.json().catch(() => ({}));
  if (!stepId || !payloadHash) return Response.json({ error: "stepId and payloadHash are required" }, { status: 400 });

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows: [run] } = await client.query(
      `SELECT id, status, started_by, pending_approval FROM runs WHERE id = $1 FOR UPDATE`, [id]);
    if (!run) { await client.query("ROLLBACK"); return Response.json({ error: "unknown run" }, { status: 404 }); }
    if (run.status !== "awaiting_approval") { await client.query("ROLLBACK"); return Response.json({ error: "run is not awaiting approval" }, { status: 409 }); }
    const p = run.pending_approval || {};
    if (p.stepId !== stepId || p.payloadHash !== payloadHash) {
      await client.query("ROLLBACK");
      return Response.json({ error: "approval does not match the pending step; reload and review it" }, { status: 409 });
    }
    if (run.started_by === auth.user.id && process.env.ALLOW_SELF_APPROVAL !== "true") {
      await client.query("ROLLBACK");
      return Response.json({ error: "the person who started a run cannot approve it" }, { status: 403 });
    }
    await client.query(
      `INSERT INTO approvals (run_id, step_id, payload_hash, approved_by) VALUES ($1, $2, $3, $4)
       ON CONFLICT (run_id, step_id, payload_hash) DO NOTHING`,
      [id, stepId, payloadHash, auth.user.id]);
    await client.query(`UPDATE runs SET status = 'queued', pending_approval = NULL, updated_at = now() WHERE id = $1`, [id]);
    await client.query("COMMIT");
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  } finally {
    client.release();
  }
  await audit(auth.user.id, "step.approve", id, { stepId, payloadHash });
  return Response.json({ ok: true });
}
