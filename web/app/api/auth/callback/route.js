import { createRemoteJWKSet, jwtVerify } from "jose";
import { pool } from "@/lib/db";
import { signSession, readCookie, SESSION_COOKIE } from "@/lib/session";
export const runtime = "nodejs";

const JWKS = createRemoteJWKSet(new URL("https://www.googleapis.com/oauth2/v3/certs"));

function fail(status, msg) {
  return Response.json({ error: msg }, { status });
}

export async function GET(req) {
  const url = new URL(req.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const saved = readCookie(req.headers.get("cookie"), "vstate");
  if (!code || !state || !saved) return fail(400, "sign-in request missing or expired");
  const [savedState, nonce] = saved.split(".");
  if (state !== savedState) return fail(400, "state mismatch");

  // Exchange the code (server to server, so the client secret never leaves the server).
  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: process.env.GOOGLE_CLIENT_ID,
      client_secret: process.env.GOOGLE_CLIENT_SECRET,
      redirect_uri: `${process.env.APP_URL}/api/auth/callback`,
      grant_type: "authorization_code",
    }),
    signal: AbortSignal.timeout(10000),
  });
  if (!tokenRes.ok) return fail(401, "token exchange failed");
  const { id_token } = await tokenRes.json();

  let claims;
  try {
    ({ payload: claims } = await jwtVerify(id_token, JWKS, {
      issuer: ["https://accounts.google.com", "accounts.google.com"],
      audience: process.env.GOOGLE_CLIENT_ID,
    }));
  } catch {
    return fail(401, "invalid identity token");
  }
  if (claims.nonce !== nonce) return fail(401, "nonce mismatch");
  if (claims.email_verified !== true) return fail(403, "email not verified");

  // Only pre-approved emails may sign in. Everyone else is refused before a user row exists.
  const allowed = (process.env.ALLOWED_EMAILS || "").split(",").map(s => s.trim().toLowerCase()).filter(Boolean);
  const email = String(claims.email).toLowerCase();
  if (!allowed.includes(email)) return fail(403, "this account is not allowed");

  const admins = (process.env.ADMIN_EMAILS || "").split(",").map(s => s.trim().toLowerCase());
  const { rows: [user] } = await pool.query(
    `INSERT INTO users (email, name, role) VALUES ($1, $2, $3)
     ON CONFLICT (email) DO UPDATE SET name = EXCLUDED.name
     RETURNING id, email`,
    [email, claims.name ?? null, admins.includes(email) ? "admin" : "viewer"],
  );

  // First sign-in joins the default team, so the person is not stuck with no workspace.
  await pool.query(`INSERT INTO team_members (team_id, user_id) SELECT $1, $2 WHERE NOT EXISTS
                    (SELECT 1 FROM team_members WHERE user_id = $2)`, ["00000000-0000-0000-0000-000000000001", user.id]);
  const token = await signSession(user.id, user.email);
  return new Response(null, {
    status: 302,
    headers: [
      ["location", "/"],
      ["set-cookie", `${SESSION_COOKIE}=${token}; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=28800`],
      ["set-cookie", "vstate=; HttpOnly; Secure; SameSite=Lax; Path=/api/auth; Max-Age=0"],
    ],
  });
}
