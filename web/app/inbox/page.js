import { pool } from "@/lib/db";
import { requirePageUser } from "@/lib/page-auth";
import { teamIdsFor } from "@/lib/scope";
import InboxItem from "./item";

export const dynamic = "force-dynamic";

// Everything waiting on a person: gated steps to approve, and unknown outcomes to review.
// Each item shows exactly what would happen. The approve button sends back the hash shown here.
export default async function Inbox() {
  const user = await requirePageUser();
  const ids = await teamIdsFor(user);
  const { rows } = await pool.query(`
    SELECT r.id, r.status, r.pending_approval, r.started_by, rec.title
    FROM runs r JOIN recordings rec ON rec.id = r.recording_id
    WHERE rec.team_id = ANY($1::uuid[]) AND r.status IN ('awaiting_approval', 'needs_review')
    ORDER BY r.updated_at DESC LIMIT 100`, [ids]);
  return (
    <main>
      <p className="eyebrow">Needs a person</p>
      <h1 className="wordmark" style={{ fontSize: "clamp(40px, 8vw, 84px)" }}>INBOX</h1>
      {rows.length === 0 && <section className="card" style={{ marginTop: 24 }}><p>Nothing is waiting.</p></section>}
      {rows.map(r => (
        <section className="card" key={r.id} style={{ marginTop: 16 }}>
          <p className="eyebrow">{r.title} · run {r.id.slice(0, 8)} · {r.status.replace("_", " ")}</p>
          <InboxItem runId={r.id} status={r.status} pending={r.pending_approval} canAct={user.role === "approver" || user.role === "admin"} />
        </section>
      ))}
    </main>
  );
}
