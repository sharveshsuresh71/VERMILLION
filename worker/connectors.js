// Connector registry and HTTP connector.
//
// Connectors are configured by the operator (env CONNECTORS), never by recorded steps:
//   CONNECTORS='{"applications":{"base":"https://portal.example.edu/api/","hosts":["portal.example.edu"],"tokenEnv":"APPS_TOKEN"}}'
// A step may only reference a connector NAME plus a relative path. Raw URLs are rejected,
// the token is only ever sent to an allowlisted host, and redirects are refused.
import { parseConnectorTarget, isConnectorTarget } from "./policy.js";
import { UnknownOutcomeError, RejectedError } from "./errors.js";

const TIMEOUT_MS = Number(process.env.CONNECTOR_TIMEOUT_MS || 10000);
export const PRIVATE_HOST = /^(localhost$|127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|0\.|\[?::1\]?$|\[?f[cd]|\[?fe80)/i;

export function loadRegistry(env = process.env) {
  if (!env.CONNECTORS) return {};
  let raw;
  try { raw = JSON.parse(env.CONNECTORS); } catch { throw new Error("CONNECTORS is not valid JSON"); }
  const registry = {};
  for (const [name, c] of Object.entries(raw)) {
    const base = new URL(c.base);
    if (base.protocol !== "https:") throw new Error(`connector ${name}: base must be https`);
    if (PRIVATE_HOST.test(base.hostname)) throw new Error(`connector ${name}: private hosts are not allowed`);
    if (!base.pathname.endsWith("/")) base.pathname += "/";
    const hosts = (c.hosts || []).map(h => String(h).toLowerCase());
    if (!hosts.includes(base.hostname)) throw new Error(`connector ${name}: base host must be in hosts`);
    registry[name] = { name, base, hosts, token: c.tokenEnv ? env[c.tokenEnv] : undefined };
  }
  return registry;
}

// Resolves a step target to a full URL, or throws. This is the only place URLs are built.
// allowInsecureForTests exists only so the test suite can use a local http server.
export function resolveTarget(registry, target, { allowInsecureForTests = false } = {}) {
  const { connector, path } = parseConnectorTarget(target);
  const c = registry[connector];
  if (!c) throw new Error(`unknown connector "${connector}"`);
  if (path.startsWith("/") || path.startsWith("\\") || path.includes("\\") || /^[a-z][a-z0-9+.-]*:/i.test(path)) {
    throw new Error(`connector path must be relative: ${path}`);
  }
  const url = new URL(path, c.base);
  if (url.origin !== c.base.origin) throw new Error(`connector ${connector}: target escapes its base`);
  if (!c.hosts.includes(url.hostname.toLowerCase())) throw new Error(`connector ${connector}: host not allowlisted`);
  if (url.username || url.password) throw new Error("credentials in URLs are not allowed");
  if (url.protocol !== "https:" && !allowInsecureForTests) throw new Error("https required");
  if (!allowInsecureForTests && PRIVATE_HOST.test(url.hostname)) throw new Error("private hosts are not allowed");
  return url;
}

// Browser steps are not executed yet (Phase 2): they report dry-run, which is NOT counted as verified.
export async function perform(step, value, {
  registry = {}, idempotencyKey, fetchImpl = fetch, allowInsecureForTests = false,
} = {}) {
  if (!isConnectorTarget(step.target)) {
    return { status: "dry-run", detail: `browser step ${step.action} ${step.target}${value !== undefined ? ` = ${value}` : ""} (browser runtime not enabled)` };
  }
  const { connector } = parseConnectorTarget(step.target);
  const c = registry[connector];
  const url = resolveTarget(registry, step.target, { allowInsecureForTests });
  const headers = { "content-type": "application/json" };
  if (idempotencyKey) headers["idempotency-key"] = idempotencyKey;
  if (c.token) headers.authorization = `Bearer ${c.token}`;
  let res;
  try {
    res = await fetchImpl(url, {
      method: "POST",
      headers,
      body: JSON.stringify({ action: step.action, target: step.target, value }),
      redirect: "manual",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch (e) {
    // Timeout or dropped connection: the target may have processed the request.
    throw new UnknownOutcomeError(`connector ${connector} did not confirm (${e.name}); outcome unknown`);
  }
  if (res.status >= 300 && res.status < 400) throw new RejectedError(`connector ${connector} redirected; refusing to follow`);
  if (res.status >= 500) throw new UnknownOutcomeError(`connector ${connector} returned ${res.status}; outcome unknown`);
  if (!res.ok) throw new RejectedError(`connector ${connector} rejected the request (${res.status})`);
  return { status: "sent", detail: `sent ${step.action} to ${connector} (${res.status})`, httpStatus: res.status };
}
