import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { userFromCookieHeader } from "./auth";
import { SESSION_COOKIE } from "./session";

// Server components: send anonymous visitors to sign-in.
export async function requirePageUser() {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  const user = await userFromCookieHeader(`${SESSION_COOKIE}=${token ?? ""}`);
  if (!user) redirect("/api/auth/login");
  return user;
}
