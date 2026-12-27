import { pool } from "@/lib/db";
import ApproveButton from "./approve";

export const dynamic = "force-dynamic";

// Run detail: status, the step log with timestamps, and the approval gate.
export default async function Run({ params }) {
  const { id } = await params;
  const { rows } = await pool.query(`SELECT * FROM runs WHERE id = $1`, [id]);
  const run = rows[0];
  if (!run) return <main><section className="card"><p>Run not found.</p></section></main>;
  return (
    <main>
      <p className="eyebrow">Run {run.id.slice(0, 8)}</p>
      <h1 className="wordmark" style={{ fontSize: "clamp(40px, 8vw, 84px)" }}>{run.status.replace("_", " ").toUpperCase()}</h1>
      <section className="card" style={{ marginTop: 24 }}>
        <ApproveButton runId={run.id} />
        <ol className="list log">
          {run.run_log.map((e, i) => (
            <li key={i}>
              <code>{new Date(e.ts).toLocaleTimeString()}</code>
              <span>{e.step}</span>
              <span className={`tag ${e.status === "failed" ? "warn" : "ok"}`}>{e.status}</span>
              <span style={{ flexBasis: "100%" }}>{e.detail}</span>
            </li>
          ))}
        </ol>
      </section>
    </main>
  );
}
