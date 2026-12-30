export const runtime = "nodejs";
export async function GET() {
  return Response.redirect(new URL("/login", process.env.APP_URL || "http://localhost:3000"), 303);
}
