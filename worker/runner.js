import { perform } from "./connectors.js";
// Executes plan steps. Mutating steps pause for approval; non-mutating steps run.
// Browser actions are simulated here; swap `perform` for Playwright in production.
export async function runSteps(steps, inputs, { onLog, approved }) {
  for (const step of steps) {
    if (step.mutates && !approved) {
      await onLog({ step: step.id, status: "awaiting_approval", detail: `${step.action} on ${step.target}` });
      return "awaiting_approval";
    }
    const value = step.input ? inputs[step.input] ?? "" : step.value;
    const detail = await perform(step, value);
    await onLog({ step: step.id, status: "ok", detail });
  }
  await onLog({ step: "done", status: "ok", detail: `${steps.length} steps completed` });
  return "done";
}

