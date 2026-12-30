import { requiresApproval, payloadHash } from "./policy.js";

// Missing or blank inputs block the run before any step executes.
export function missingInputs(steps, inputs = {}) {
  const keys = [...new Set(steps.filter(s => s.input).map(s => s.input))];
  return keys.filter(k => inputs[k] === undefined || inputs[k] === null || String(inputs[k]).trim() === "");
}

// Runs steps from `startIndex` (the resume cursor). Completed steps are never re-run.
// A gated step runs only if an approval exists for its stepId AND its payload hash.
// Outcomes:
//   done | awaiting_approval | failed (definite rejection) | needs_review (outcome unknown)
//   interrupted (shouldStop asked us to stop between steps; safe to resume later)
export async function runSteps(steps, inputs = {}, {
  scope = "run", runId = "run", startIndex = 0, approvals = new Map(),
  perform, onLog, onProgress, shouldStop = () => false,
}) {
  const missing = missingInputs(steps, inputs);
  if (missing.length) {
    await onLog({ step: "preflight", status: "failed", detail: `missing inputs: ${missing.join(", ")}` });
    return { status: "failed", cursor: startIndex };
  }
  for (let i = startIndex; i < steps.length; i++) {
    if (shouldStop()) {
      await onLog({ step: "worker", status: "interrupted", detail: `stopped before ${steps[i].id}; will resume` });
      return { status: "interrupted", cursor: i };
    }
    const step = steps[i];
    const value = step.input ? inputs[step.input] : step.value;
    const hash = payloadHash(step.id, step.action, step.target, value);
    const pending = { stepId: step.id, index: i, action: step.action, target: step.target, value: value ?? null, payloadHash: hash };
    if (requiresApproval(step) && approvals.get(step.id) !== hash) {
      await onLog({ step: step.id, status: "awaiting_approval", detail: `${step.action} on ${step.target}` });
      return { status: "awaiting_approval", cursor: i, pending };
    }
    // Stable across reruns with the same recording, step and values, so the effect ledger can dedupe.
    const idempotencyKey = `${scope}:${step.id}:${hash}`;
    let result;
    try {
      result = await perform(step, value, { idempotencyKey, runId });
    } catch (e) {
      if (e.code === "UNKNOWN_OUTCOME") {
        await onLog({ step: step.id, status: "unknown", detail: e.message });
        return { status: "needs_review", cursor: i, pending: { ...pending, reason: e.message } };
      }
      if (e.code === "REJECTED") {
        await onLog({ step: step.id, status: "failed", detail: e.message });
        return { status: "failed", cursor: i };
      }
      throw e;
    }
    await onLog({ step: step.id, status: result.status, detail: result.detail });
    await onProgress?.(i + 1);
  }
  await onLog({ step: "done", status: "ok", detail: `${steps.length} steps completed` });
  return { status: "done", cursor: steps.length };
}
