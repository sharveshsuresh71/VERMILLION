import { pool } from "./db";
import { readCookie, verifySession, SESSION_COOKIE, hasRole } from "./session";
import { hashToken, TOKEN_PREFIX } from "./tokens";

// Loads the current user from the session cookie. Roles are read from the DB on every call,
// so a role change or removal takes effect immediately.
export async function userFromCookieHeader(cookieHeader) {
  const session = await verifySession(readCookie(cookieHeader, SESSION_COOKIE));
  if (!session) return null;
  const { rows } = await pool.query(`SELECT id, email, role FROM users WHERE id = $1`, [session.userId]);
  return rows[0] ?? null;
}

// Bearer tokens (recorder extension). Revoked tokens fail immediately.
export async function userFromBearer(authHeader) {
  const m = /^Bearer (vtk_[A-Za-z0-9_-]+)$/.exec(authHeader || "");
  if (!m || !m[1].startsWith(TOKEN_PREFIX)) return null;
  const { rows: [row] } = await pool.query(
    `UPDATE api_tokens t SET last_used_at = now() FROM users u
     WHERE t.token_hash = $1 AND t.revoked_at IS NULL AND u.id = t.user_id
     RETURNING u.id, u.email, u.role`, [hashToken(m[1])]);
  return row ?? null;
}

// For route handlers: returns { user } or { error: Response }.
export async function requireRole(req, needed) {
  const user = (await userFromBearer(req.headers.get("authorization")))
    ?? (await userFromCookieHeader(req.headers.get("cookie")));
  if (!user) return { error: Response.json({ error: "sign in required" }, { status: 401 }) };
  if (!hasRole(user.role, needed)) return { error: Response.json({ error: `requires role: ${needed}` }, { status: 403 }) };
  return { user };
}

export { SESSION_COOKIE };
