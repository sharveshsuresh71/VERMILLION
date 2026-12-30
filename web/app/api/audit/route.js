import { pool } from "@/lib/db";
import { requireRole } from "@/lib/auth";
export const runtime = "nodejs";

// Audit export (admin). CSV, newest first, with the actor's email.
function csv(v) {
  const s = v == null ? "" : typeof v === "string" ? v : JSON.stringify(v);
  return `"${s.replace(/"/g, '""')}"`;
}

export async function GET(req) {
  const auth = await requireRole(req, "admin");
  if (auth.error) return auth.error;
  const url = new URL(req.url);
  const since = url.searchParams.get("since") || "1970-01-01";
  const { rows } = await pool.query(
    `SELECT a.id, a.created_at, u.email, a.action, a.target, a.detail
     FROM audit_log a LEFT JOIN users u ON u.id = a.actor_id
     WHERE a.created_at >= $1 ORDER BY a.id DESC LIMIT 10000`, [since]);
  const lines = ["id,created_at,actor,action,target,detail",
    ...rows.map(r => [r.id, r.created_at.toISOString(), r.email, r.action, r.target, r.detail].map(csv).join(","))];
  return new Response(lines.join("\n") + "\n", {
    headers: { "content-type": "text/csv", "content-disposition": `attachment; filename="audit-${new Date().toISOString().slice(0, 10)}.csv"` },
  });
}
