// Turns a raw recording into a structured plan: steps, inputs, checks.
// Uses the Vercel AI SDK (generateObject + zod schema) when ANTHROPIC_API_KEY is set;
// otherwise a deterministic fallback so the pipeline still runs offline.
import { generateObject } from "ai";
import { anthropic } from "@ai-sdk/anthropic";
import { z } from "zod";

export const PlanSchema = z.object({
  steps: z.array(z.object({
    id: z.string(),
    action: z.string(),
    target: z.string(),
    input: z.string().optional(),
    mutates: z.boolean(),
  })),
  inputs: z.array(z.string()),
  checks: z.array(z.string()),
});

const MUTATING = ["submit", "delete", "send", "pay"];

export async function buildPlan(recording) {
  if (process.env.ANTHROPIC_API_KEY) {
    try {
      const { object } = await generateObject({
        model: anthropic(process.env.VERMILION_MODEL || "claude-haiku-5-5"),
        schema: PlanSchema,
        prompt:
          "Turn this recorded browser workflow into a plan. Use {{name}} placeholders as inputs. " +
          "Mark submit, delete, send and pay as mutates=true. Steps:\n" +
          JSON.stringify(recording.steps),
      });
      return object;
    } catch (e) {
      console.warn("LLM plan failed, using fallback:", e.message);
    }
  }
  return fallbackPlan(recording);
}

export function fallbackPlan(recording) {
  const steps = recording.steps.map((s, i) => ({
    id: `s${i + 1}`,
    action: s.action,
    target: s.target,
    input: s.value && /^\{\{.+\}\}$/.test(s.value) ? s.value.slice(2, -2) : undefined,
    value: s.value,
    mutates: MUTATING.includes(s.action),
  }));
  const inputs = [...new Set(steps.filter(s => s.input).map(s => s.input))];
  return {
    steps,
    inputs,
    checks: ["every required input is provided before run", "mutating steps require human approval"],
  };
}
