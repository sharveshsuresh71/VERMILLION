import { randomBytes } from "node:crypto";
export const runtime = "nodejs";

// Starts Google sign-in (OIDC, authorization code flow). State and nonce live in a short-lived cookie.
// If GOOGLE_CLIENT_ID or APP_URL is missing, Google answers "Error 400: invalid_request". Refuse here instead,
// with a message that names the setting to fix.
export async function GET() {
  const clientId = (process.env.GOOGLE_CLIENT_ID || "").trim();
  const appUrl = (process.env.APP_URL || "").trim().replace(/\/+$/, "");
  const missing = [!clientId && "GOOGLE_CLIENT_ID", !appUrl && "APP_URL"].filter(Boolean);
  if (missing.length) {
    return Response.json({ error: `sign-in is not configured: set ${missing.join(", ")} in the Vercel environment and redeploy` }, { status: 500 });
  }
  const state = randomBytes(24).toString("base64url");
  const nonce = randomBytes(24).toString("base64url");
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.search = new URLSearchParams({
    client_id: clientId,
    redirect_uri: `${appUrl}/api/auth/callback`,
    response_type: "code",
    scope: "openid email profile",
    state,
    nonce,
    prompt: "select_account",
  }).toString();
  return new Response(null, {
    status: 302,
    headers: {
      location: url.toString(),
      "set-cookie": `vstate=${state}.${nonce}; HttpOnly; Secure; SameSite=Lax; Path=/api/auth; Max-Age=600`,
    },
  });
}
