import { pool } from "@/lib/db";
import { requirePageUser } from "@/lib/page-auth";
import { teamIdsFor } from "@/lib/scope";

export const dynamic = "force-dynamic";

// Run history: the recent runs in the caller's teams. Each row links to /runs/[id] for the detail view.
export default async function Runs() {
  const user = await requirePageUser();
  const ids = await teamIdsFor(user);
  const { rows } = ids.length === 0 ? { rows: [] } : await pool.query(
    `SELECT r.id, r.status, r.created_at, r.updated_at, rec.title
       FROM runs r JOIN recordings rec ON rec.id = r.recording_id
      WHERE rec.team_id = ANY($1::uuid[])
      ORDER BY r.created_at DESC LIMIT 50`, [ids]);
  return (
    <main>
      <p className="eyebrow">History</p>
      <h1 className="wordmark" style={{ fontSize: "clamp(40px, 8vw, 84px)" }}>RUNS</h1>
      <section className="card" style={{ marginTop: 24 }}>
        {rows.length === 0 ? (
          <p>No runs yet. Start one from a planned recording.</p>
        ) : (
          <ol className="list">
            {rows.map(r => (
              <li key={r.id}>
                <a href={`/runs/${r.id}`}><strong>{r.title ?? "Untitled recording"}</strong></a>
                <span className={`tag ${r.status === "failed" ? "warn" : "ok"}`}>{r.status.replace(/_/g, " ")}</span>
                <code>{new Date(r.created_at).toLocaleString()}</code>
              </li>
            ))}
          </ol>
        )}
      </section>
    </main>
  );
}
