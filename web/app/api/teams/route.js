import { pool } from "@/lib/db";
import { requireRole } from "@/lib/auth";
import { audit } from "@/lib/audit";
export const runtime = "nodejs";

// Add a person to a team by email (admin). They must already have signed in once.
export async function POST(req, { params }) {
  const auth = await requireRole(req, "admin");
  if (auth.error) return auth.error;
  const { id } = await params;
  const { email, role } = await req.json().catch(() => ({}));
  const { rows: [user] } = await pool.query(`SELECT id, email FROM users WHERE email = $1`, [String(email || "").toLowerCase()]);
  if (!user) return Response.json({ error: "that person has not signed in yet" }, { status: 404 });
  const { rows: [team] } = await pool.query(`SELECT id FROM teams WHERE id = $1`, [id]);
  if (!team) return Response.json({ error: "unknown team" }, { status: 404 });
  await pool.query(`INSERT INTO team_members (team_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`, [id, user.id]);
  await audit(auth.user.id, "team.member.add", id, { email: user.email, role: role ?? null });
  return Response.json({ ok: true });
}

export async function DELETE(req, { params }) {
  const auth = await requireRole(req, "admin");
  if (auth.error) return auth.error;
  const { id } = await params;
  const userId = new URL(req.url).searchParams.get("userId");
  await pool.query(`DELETE FROM team_members WHERE team_id = $1 AND user_id = $2`, [id, userId]);
  await audit(auth.user.id, "team.member.remove", id, { userId });
  return Response.json({ ok: true });
}
