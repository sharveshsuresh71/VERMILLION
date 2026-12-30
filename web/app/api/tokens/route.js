import { pool } from "@/lib/db";
import { requireRole } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { hashToken, newToken } from "@/lib/tokens";
export const runtime = "nodejs";

// Create a token (operator). The plain token is returned once and never stored.
export async function POST(req) {
  const auth = await requireRole(req, "operator");
  if (auth.error) return auth.error;
  const { name = "recorder" } = await req.json().catch(() => ({}));
  const token = newToken();
  await pool.query(`INSERT INTO api_tokens (user_id, name, token_hash) VALUES ($1, $2, $3)`,
    [auth.user.id, String(name).slice(0, 60), hashToken(token)]);
  await audit(auth.user.id, "token.create", String(name).slice(0, 60));
  return Response.json({ token });
}

// Revoke one of your own tokens by id.
export async function DELETE(req) {
  const auth = await requireRole(req, "operator");
  if (auth.error) return auth.error;
  const id = new URL(req.url).searchParams.get("id");
  const { rowCount } = await pool.query(
    `UPDATE api_tokens SET revoked_at = now() WHERE id = $1 AND user_id = $2 AND revoked_at IS NULL`, [id, auth.user.id]);
  if (!rowCount) return Response.json({ error: "no such token" }, { status: 404 });
  await audit(auth.user.id, "token.revoke", id);
  return Response.json({ ok: true });
}
