import { pool } from "@/lib/db";
import { requireRole } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { extensionCors } from "@/lib/cors";
import { teamIdsFor, canUseTeam } from "@/lib/scope";
export const runtime = "nodejs";

export async function OPTIONS(req) {
  return new Response(null, { status: 204, headers: extensionCors(req) });
}

// POST: save a recording into a team you belong to (operator).
export async function POST(req) {
  const cors = extensionCors(req);
  const auth = await requireRole(req, "operator");
  if (auth.error) return withHeaders(auth.error, cors);
  const { title, steps, teamId } = await req.json().catch(() => ({}));
  if (!title || !Array.isArray(steps) || steps.length === 0 || steps.length > 500) {
    return withHeaders(Response.json({ error: "title and 1-500 steps are required" }, { status: 400 }), cors);
  }
  let team = teamId;
  if (!team) {
    const ids = await teamIdsFor(auth.user);
    if (ids.length !== 1) return withHeaders(Response.json({ error: "choose a team" }, { status: 400 }), cors);
    team = ids[0];
  }
  if (!(await canUseTeam(auth.user, team))) return withHeaders(Response.json({ error: "not a member of that team" }, { status: 403 }), cors);
  const id = crypto.randomUUID();
  await pool.query(`INSERT INTO recordings (id, title, steps, owner_id, team_id) VALUES ($1, $2, $3, $4, $5)`,
    [id, title, JSON.stringify(steps), auth.user.id, team]);
  await audit(auth.user.id, "recording.create", id, { title, steps: steps.length, team });
  return withHeaders(Response.json({ id }), cors);
}

// GET: recordings in your teams (viewer).
export async function GET(req) {
  const auth = await requireRole(req, "viewer");
  if (auth.error) return auth.error;
  const ids = await teamIdsFor(auth.user);
  const { rows } = await pool.query(
    `SELECT id, title, status, created_at FROM recordings WHERE team_id = ANY($1::uuid[]) ORDER BY created_at DESC LIMIT 50`, [ids]);
  return Response.json(rows);
}

function withHeaders(res, headers) {
  for (const [k, v] of Object.entries(headers)) res.headers.set(k, v);
  return res;
}
