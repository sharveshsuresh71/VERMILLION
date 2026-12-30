import { pool } from "@/lib/db";
import { verifyPassword } from "@/lib/password";
import { signSession, SESSION_COOKIE } from "@/lib/session";
export const runtime = "nodejs";

export async function POST(req) {
  try {
    const { email, password } = await req.json();
    const normalized = String(email || "").trim().toLowerCase();
    if (!normalized || typeof password !== "string") return Response.json({ error: "Enter your email and password." }, { status: 400 });
    const { rows: [user] } = await pool.query("SELECT id, email, password_hash FROM users WHERE email = $1", [normalized]);
    if (!user || !await verifyPassword(password, user.password_hash)) return Response.json({ error: "Invalid email or password." }, { status: 401 });
    const token = await signSession(user.id, user.email);
    return Response.json({ ok: true }, { headers: { "set-cookie": `${SESSION_COOKIE}=${token}; HttpOnly; ${process.env.NODE_ENV === "production" ? "Secure; " : ""}SameSite=Lax; Path=/; Max-Age=28800` } });
  } catch (error) {
    return Response.json({ error: "Sign-in is temporarily unavailable." }, { status: 500 });
  }
}
