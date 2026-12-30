import { SESSION_COOKIE } from "@/lib/session";
export const runtime = "nodejs";

export async function POST() {
  return new Response(null, { status: 204, headers: { "set-cookie": `${SESSION_COOKIE}=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0` } });
}
