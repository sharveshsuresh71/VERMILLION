// Connected-app registry. Each connector handles steps whose target matches its prefix.
//  - "api:<path>"  real HTTP connector: POSTs {action, target, value} to CONNECTOR_BASE_URL/<path>.
//                  Without CONNECTOR_BASE_URL it runs in dry-run mode and says so in the log.
//  - anything else: dry-run logging (no external effect).
// Browser automation (Playwright) can be registered here the same way.

const TIMEOUT_MS = Number(process.env.CONNECTOR_TIMEOUT_MS || 10000);

async function httpConnector(step, value) {
  const base = process.env.CONNECTOR_BASE_URL;
  const path = step.target.slice("api:".length);
  if (!base) return `dry-run POST ${path} (set CONNECTOR_BASE_URL to send for real)`;
  const res = await fetch(new URL(path, base), {
    method: "POST",
    headers: { "content-type": "application/json", ...(process.env.CONNECTOR_TOKEN ? { authorization: `Bearer ${process.env.CONNECTOR_TOKEN}` } : {}) },
    body: JSON.stringify({ action: step.action, target: step.target, value }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`connector ${path} returned ${res.status}`);
  return `sent ${step.action} to ${path} (${res.status})`;
}

export async function perform(step, value) {
  if (step.target?.startsWith("api:")) return httpConnector(step, value);
  return `dry-run ${step.action} ${step.target}${value !== undefined ? ` = ${value}` : ""}`;
}
