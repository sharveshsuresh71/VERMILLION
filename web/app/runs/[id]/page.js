import { pool } from "@/lib/db";
import { requirePageUser } from "@/lib/page-auth";
import { runForUser } from "@/lib/scope";
import ApproveButton from "./approve";

export const dynamic = "force-dynamic";

// Run detail: status, the step log, and the pending step with the exact values to review.
export default async function Run({ params }) {
  const user = await requirePageUser();
  const { id } = await params;
  const access = await runForUser(user, id);
  const run = access.run;
  if (!run) return <main><section className="card"><p>Run not found.</p></section></main>;
  return (
    <main>
      <p className="eyebrow">Run {run.id.slice(0, 8)}</p>
      <h1 className="wordmark" style={{ fontSize: "clamp(40px, 8vw, 84px)" }}>{run.status.replace(/_/g, " ").toUpperCase()}</h1>
      <section className="card" style={{ marginTop: 24 }}>
        {run.status === "awaiting_approval" && run.pending_approval && (
          <div className="card">
            <p>Waiting on step <code>{run.pending_approval.stepId}</code>: {run.pending_approval.action} on <code>{run.pending_approval.target}</code>
              {run.pending_approval.value != null && <> with value <code>{String(run.pending_approval.value)}</code></>}</p>
          </div>
        )}
        <ApproveButton
          runId={run.id}
          pending={run.status === "awaiting_approval" ? run.pending_approval : null}
        />
        {run.status === "needs_review" && <p className="help">This step's outcome is unknown. Resolve it from the inbox.</p>}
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
      <section className="card" style={{ marginTop: 16 }}>
        <h2>Screenshots</h2>
        {run.run_log.filter(e => e.status === "verified").map((e, i) => (
          <figure key={i}><figcaption>{e.step}: {e.detail}</figcaption>
            <img alt={`step ${e.step}`} src={`/api/runs/${run.id}/screens/${e.step}`} style={{ maxWidth: "100%" }} /></figure>
        ))}
      </section>
    </main>
  );
}
