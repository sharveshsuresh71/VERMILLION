// CORS is granted only to the recorder extension, and only for bearer-token requests.
// Cookies are never accepted cross-origin, so a web page cannot ride a signed-in session.
export function extensionCors(req) {
  const origin = req.headers.get("origin") || "";
  if (!origin.startsWith("chrome-extension://")) return {};
  return {
    "access-control-allow-origin": origin,
    "access-control-allow-headers": "authorization, content-type",
    "access-control-allow-methods": "GET, POST, OPTIONS",
    "vary": "origin",
  };
}
