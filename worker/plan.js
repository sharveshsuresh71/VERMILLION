// Turns a recording into a plan. The plan is ALWAYS derived from the recorded steps:
// the LLM (optional) may only relabel step ids. Actions, targets, values and inputs come from
// the recording, and approval flags are recomputed by code (see policy.js).
import { generateObject } from "ai";
import { anthropic } from "@ai-sdk/anthropic";
import { z } from "zod";
import { requiresApproval, isConnectorTarget } from "./policy.js";
import { resolveTarget } from "./connectors.js";

export const PlanSchema = z.object({
  steps: z.array(z.object({ id: z.string().max(40), action: z.string(), target: z.string() })),
});

const PLACEHOLDER = /^\{\{([A-Za-z0-9_]{1,64})\}\}$/;

// Deterministic plan. Used directly, or as the base the LLM output is checked against.
export function fallbackPlan(recording) {
  const steps = recording.steps.map((s, i) => {
    const m = PLACEHOLDER.exec(s.value || "");
    const step = {
      id: `s${i + 1}`,
      action: s.action,
      target: s.target,
      input: m ? m[1] : undefined,
      value: s.value,
      mutates: false,
    };
    step.mutates = requiresApproval(step);
    return step;
  });
  const inputs = [...new Set(steps.filter(s => s.input).map(s => s.input))];
  return {
    steps,
    inputs,
    checks: ["every required input is provided before run", "gated steps require per-step human approval"],
  };
}

// Checks LLM output against the recording. Throws on any divergence.
export function finalizePlan(llmPlan, recording, registry) {
  const base = fallbackPlan(recording);
  if (llmPlan.steps.length !== base.steps.length) throw new Error("LLM plan has a different number of steps");
  const steps = base.steps.map((b, i) => {
    const l = llmPlan.steps[i];
    if (l.action !== b.action || l.target !== b.target) throw new Error(`LLM plan diverges from recording at step ${i + 1}`);
    return { ...b, id: l.id || b.id };
  });
  // Labels must be unique, or approvals (keyed by step id) would be ambiguous.
  if (new Set(steps.map(s => s.id)).size !== steps.length) throw new Error("duplicate step ids in LLM plan");
  return { ...base, steps };
}

// Every connector target must resolve at plan time, not first at run time.
export function validateConnectors(steps, registry) {
  for (const s of steps) {
    if (isConnectorTarget(s.target)) resolveTarget(registry, s.target);
  }
}

export async function buildPlan(recording, { registry = {}, env = process.env } = {}) {
  const base = fallbackPlan(recording);
  validateConnectors(base.steps, registry);
  if (env.ANTHROPIC_API_KEY) {
    try {
      const { object } = await generateObject({
        model: anthropic(env.VERMILION_MODEL || "claude-haiku-5-5"),
        schema: PlanSchema,
        abortSignal: AbortSignal.timeout(20000),
        prompt:
          "Give each recorded step a short id (letters, digits, dashes). Do not change actions or targets.\n" +
          JSON.stringify(recording.steps.map(s => ({ action: s.action, target: s.target }))),
      });
      return finalizePlan(object, recording, registry);
    } catch (e) {
      console.warn("LLM plan rejected, using deterministic plan:", e.message);
    }
  }
  return base;
}
