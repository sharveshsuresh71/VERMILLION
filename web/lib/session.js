// Session tokens: HS256 JWT in an httpOnly cookie. No DB access here, so it is easy to test.
import { SignJWT, jwtVerify } from "jose";

export const SESSION_COOKIE = "vsess";
const TTL = "8h";

function key() {
  const s = process.env.AUTH_SECRET;
  if (!s || s.length < 32) throw new Error("AUTH_SECRET must be set (32+ characters)");
  return new TextEncoder().encode(s);
}

export async function signSession(userId, email) {
  return new SignJWT({ email })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(userId)
    .setIssuedAt()
    .setExpirationTime(TTL)
    .sign(key());
}

// Returns { userId, email } or null. Never throws to the caller.
export async function verifySession(token) {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, key(), { algorithms: ["HS256"] });
    return { userId: payload.sub, email: payload.email };
  } catch {
    return null;
  }
}

export function readCookie(cookieHeader, name) {
  for (const part of (cookieHeader || "").split(";")) {
    const i = part.indexOf("=");
    if (i > 0 && part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim());
  }
  return null;
}

export const ROLE_RANK = { viewer: 0, operator: 1, approver: 2, admin: 3 };

export function hasRole(role, needed) {
  return (ROLE_RANK[role] ?? -1) >= ROLE_RANK[needed];
}
