import { pool } from "@/lib/db";
import { requireRole } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { runForUser } from "@/lib/scope";
export const runtime = "nodejs";

// A reviewer resolves a step whose outcome is unknown (the worker lost track of it mid-send).
//   decision "sent":     the target did apply it. The step is marked done and the run continues after it.
//   decision "not_sent": the target did not apply it. The effect is cleared, so the step can be retried.
// Both decisions are audited. The reviewer must check the target system before choosing.
export async function POST(req, { params }) {
  const auth = await requireRole(req, "approver");
  if (auth.error) return auth.error;
  const { id } = await params;
  const access = await runForUser(auth.user, id);
  if (access.missing) return Response.json({ error: "unknown run" }, { status: 404 });
  const { decision } = await req.json().catch(() => ({}));
  if (decision !== "sent" && decision !== "not_sent") {
    return Response.json({ error: "decision must be 'sent' or 'not_sent'" }, { status: 400 });
  }

  const client = await pool.connect();
  let out;
  try {
    await client.query("BEGIN");
    const { rows: [run] } = await client.query(
      `SELECT id, status, started_by, in_flight, current_step_index FROM runs WHERE id = $1 FOR UPDATE`, [id]);
    if (!run) { await client.query("ROLLBACK"); return Response.json({ error: "unknown run" }, { status: 404 }); }
    if (run.status !== "needs_review" || !run.in_flight) {
      await client.query("ROLLBACK");
      return Response.json({ error: "run has no step waiting for review" }, { status: 409 });
    }
    if (run.started_by === auth.user.id && process.env.ALLOW_SELF_APPROVAL !== "true") {
      await client.query("ROLLBACK");
      return Response.json({ error: "the person who started a run cannot resolve it" }, { status: 403 });
    }
    const key = run.in_flight.key;
    if (decision === "sent") {
      await client.query(`UPDATE effects SET status = 'sent', detail = 'confirmed sent by reviewer', updated_at = now() WHERE key = $1`, [key]);
      await client.query(
        `UPDATE runs SET status = 'queued', current_step_index = $2, in_flight = NULL, pending_approval = NULL, updated_at = now() WHERE id = $1`,
        [id, run.current_step_index + 1]);
    } else {
      await client.query(`DELETE FROM effects WHERE key = $1`, [key]);
      await client.query(
        `UPDATE runs SET status = 'queued', in_flight = NULL, pending_approval = NULL, updated_at = now() WHERE id = $1`, [id]);
    }
    await client.query("COMMIT");
    out = { ok: true };
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  } finally {
    client.release();
  }
  await audit(auth.user.id, `step.resolve.${decision}`, id, { key: undefined });
  return Response.json(out);
}
