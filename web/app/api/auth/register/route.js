import { pool } from "@/lib/db";
import { hashPassword } from "@/lib/password";
import { signSession, SESSION_COOKIE } from "@/lib/session";
export const runtime = "nodejs";

export async function POST(req) {
  try {
    const { email, password, name } = await req.json();
    const normalized = String(email || "").trim().toLowerCase();
    if (!/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(normalized)) return Response.json({ error: "Enter a valid email address." }, { status: 400 });
    if (typeof password !== "string" || password.length < 10) return Response.json({ error: "Use a password with at least 10 characters." }, { status: 400 });
    const allowed = (process.env.ALLOWED_EMAILS || "").split(",").map(v => v.trim().toLowerCase()).filter(Boolean);
    if (allowed.length && !allowed.includes(normalized)) return Response.json({ error: "This email is not on the allowed list." }, { status: 403 });
    const passwordHash = await hashPassword(password);
    const { rows: existingRows } = await pool.query("SELECT id, email, password_hash FROM users WHERE email = $1", [normalized]);
    let user;
    if (existingRows[0]) {
      // Existing Google-era accounts can set their first password only when the email is allowlisted.
      if (!allowed.includes(normalized) || existingRows[0].password_hash) {
        return Response.json({ error: "An account with this email already exists or is not approved for password setup." }, { status: 409 });
      }
      const { rows } = await pool.query("UPDATE users SET password_hash = $2 WHERE id = $1 RETURNING id, email", [existingRows[0].id, passwordHash]);
      user = rows[0];
    } else {
      const { rows: countRows } = await pool.query("SELECT COUNT(*)::int AS count FROM users");
      const isFirst = countRows[0].count === 0;
      const { rows } = await pool.query(
        "INSERT INTO users (email, name, role, password_hash) VALUES ($1, $2, $3, $4) RETURNING id, email",
        [normalized, String(name || "").trim().slice(0, 100) || null, isFirst ? "admin" : "viewer", passwordHash]
      );
      user = rows[0];
      await pool.query("INSERT INTO team_members (team_id, user_id) VALUES ($1, $2) ON CONFLICT DO NOTHING", ["00000000-0000-0000-0000-000000000001", user.id]);
    }
    const token = await signSession(user.id, user.email);
    return Response.json({ ok: true }, { status: 201, headers: { "set-cookie": `${SESSION_COOKIE}=${token}; HttpOnly; ${process.env.NODE_ENV === "production" ? "Secure; " : ""}SameSite=Lax; Path=/; Max-Age=28800` } });
  } catch (error) {
    if (error?.code === "23505") return Response.json({ error: "An account with this email already exists." }, { status: 409 });
    return Response.json({ error: "Account creation is temporarily unavailable." }, { status: 500 });
  }
}
