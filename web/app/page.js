import { pool } from "@/lib/db";
import { requirePageUser } from "@/lib/page-auth";
import { teamIdsFor } from "@/lib/scope";

export const dynamic = "force-dynamic";

// Only runs where every step really executed count as verified. Dry-run steps (browser steps
// until the Phase 2 runtime exists) are reported separately and never credited as time saved.
const MINUTES_PER_RUN = Number(process.env.MANUAL_MINUTES_PER_RUN || 12);

export default async function Dashboard() {
  const user = await requirePageUser();
  const ids = await teamIdsFor(user);
  const { rows } = await pool.query(`
    SELECT
      COUNT(*) FILTER (WHERE status = 'done' AND NOT jsonb_path_exists(run_log, '$[*] ? (@.status == "dry-run")'))::int AS verified,
      COUNT(*) FILTER (WHERE status = 'done' AND jsonb_path_exists(run_log, '$[*] ? (@.status == "dry-run")'))::int AS unverified,
      COUNT(*) FILTER (WHERE status = 'failed')::int AS failed,
      COUNT(*) FILTER (WHERE status = 'awaiting_approval')::int AS pending
    FROM runs r JOIN recordings rec ON rec.id = r.recording_id WHERE rec.team_id = ANY($1::uuid[])`, [ids]);
  const { verified, unverified, failed, pending } = rows[0];
  const hoursSaved = ((verified * MINUTES_PER_RUN) / 60).toFixed(1);
  return (
    <main>
      <p className="eyebrow">Impact</p>
      <h1 className="wordmark" style={{ fontSize: "clamp(40px, 8vw, 84px)" }}>DASHBOARD</h1>
      <div className="stats" style={{ marginTop: 24 }}>
        <div className="stat"><b>{verified}</b><span>Verified runs</span></div>
        <div className="stat"><b>{unverified}</b><span>Dry-run (not counted)</span></div>
        <div className="stat"><b>{failed}</b><span>Failed runs</span></div>
        <div className="stat"><b>{pending}</b><span>Awaiting approval</span></div>
        <div className="stat"><b>{hoursSaved}h</b><span>Time saved (verified only)</span></div>
      </div>
      <p className="help" style={{ marginTop: 16 }}>Assumes {MINUTES_PER_RUN} manual minutes per verified run. Set MANUAL_MINUTES_PER_RUN to your own baseline.</p>
    </main>
  );
}
