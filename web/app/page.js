import { pool } from "@/lib/db";

export const dynamic = "force-dynamic";

// Dashboard: the measurable claim. Hours saved = completed runs × manual minutes per run.
const MANUAL_MINUTES_PER_RUN = Number(process.env.MANUAL_MINUTES_PER_RUN || 12);

export default async function Dashboard() {
  const { rows } = await pool.query(`
    SELECT
      COUNT(*) FILTER (WHERE status = 'done')::int AS done,
      COUNT(*) FILTER (WHERE status = 'failed')::int AS failed,
      COUNT(*) FILTER (WHERE status = 'awaiting_approval')::int AS pending
    FROM runs`);
  const { done, failed, pending } = rows[0];
  const hoursSaved = ((done * MANUAL_MINUTES_PER_RUN) / 60).toFixed(1);
  return (
    <main>
      <p className="eyebrow">Impact</p>
      <h1 className="wordmark" style={{ fontSize: "clamp(40px, 8vw, 84px)" }}>DASHBOARD</h1>
      <div className="stats" style={{ marginTop: 24 }}>
        <div className="stat"><b>{done}</b><span>Completed runs</span></div>
        <div className="stat"><b>{failed}</b><span>Failed runs</span></div>
        <div className="stat"><b>{pending}</b><span>Awaiting approval</span></div>
        <div className="stat"><b>{hoursSaved}h</b><span>Time saved</span></div>
      </div>
      <p className="help" style={{ marginTop: 16 }}>Time saved assumes {MANUAL_MINUTES_PER_RUN} manual minutes per completed run.</p>
    </main>
  );
}
