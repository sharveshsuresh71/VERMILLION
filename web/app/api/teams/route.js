import { pool } from "@/lib/db";
import { requireRole } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { teamIdsFor } from "@/lib/scope";
export const runtime = "nodejs";

// GET: teams you belong to (admins see all). POST: create a team (admin).
export async function GET(req) {
  const auth = await requireRole(req, "viewer");
  if (auth.error) return auth.error;
  const ids = await teamIdsFor(auth.user);
  const { rows } = await pool.query(`SELECT id, name FROM teams WHERE id = ANY($1::uuid[]) ORDER BY name`, [ids]);
  return Response.json(rows);
}

export async function POST(req) {
  const auth = await requireRole(req, "admin");
  if (auth.error) return auth.error;
  const { name } = await req.json().catch(() => ({}));
  if (!name || String(name).trim().length < 2) return Response.json({ error: "team name is required" }, { status: 400 });
  const { rows: [team] } = await pool.query(`INSERT INTO teams (id, name) VALUES (gen_random_uuid(), $1) RETURNING id, name`, [String(name).trim().slice(0, 80)]);
  await audit(auth.user.id, "team.create", team.id, { name: team.name });
  return Response.json(team);
}
