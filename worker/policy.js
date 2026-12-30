// Deterministic policy. Code decides what needs approval; the LLM can only ADD requirements.
import { createHash } from "node:crypto";

export const MUTATING_ACTIONS = ["submit", "delete", "send", "pay", "upload", "confirm"];

export function isConnectorTarget(target) {
  return typeof target === "string" && target.startsWith("api:");
}

// Any step that leaves the app (connector target) or changes state (mutating action) needs approval.
// A step-level `mutates: false` from the planner is ignored: it can never remove a gate.
export function requiresApproval(step) {
  return MUTATING_ACTIONS.includes(step.action) || isConnectorTarget(step.target) || step.mutates === true;
}

// "api:<connector>/<path>" -> { connector, path }. Anything else is rejected.
export function parseConnectorTarget(target) {
  const m = /^api:([a-z0-9_-]{1,64})\/(.+)$/i.exec(target || "");
  if (!m) throw new Error(`invalid connector target: ${JSON.stringify(target)}`);
  return { connector: m[1], path: m[2] };
}

// Binds an approval to the exact step and the exact values the approver saw.
export function payloadHash(stepId, action, target, value) {
  return createHash("sha256")
    .update(JSON.stringify([stepId, action, target, value ?? null]))
    .digest("hex");
}
