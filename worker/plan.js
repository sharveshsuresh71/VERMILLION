// Turns a recording into a plan. The LLM may only relabel step ids; all actions,
// targets, values and approval flags remain grounded in the original recording.
import { z } from "zod";
import { requiresApproval, isConnectorTarget } from "./policy.js";
import { resolveTarget } from "./connectors.js";

export const PlanSchema = z.object({
  steps: z.array(z.object({ id: z.string().max(40), action: z.string(), target: z.string() })),
});

const PLACEHOLDER = /^\\{\\{([A-Za-z0-9_]{1,64})\\}\\}$/;

export function fallbackPlan(recording) {
  const steps = recording.steps.map((s, i) => {
    const m = PLACEHOLDER.exec(s.value || "");
    const step = { id: `s${i + 1}`, action: s.action, target: s.target, input: m ? m[1] : undefined, value: s.value, mutates: false };
    step.mutates = requiresApproval(step);
    return step;
  });
  const inputs = [...new Set(steps.filter(s => s.input).map(s => s.input))];
  return { steps, inputs, checks: ["every required input is provided before run", "gated steps require per-step human approval"] };
}

export function finalizePlan(llmPlan, recording, registry) {
  const base = fallbackPlan(recording);
  if (llmPlan.steps.length !== base.steps.length) throw new Error("LLM plan has a different number of steps");
  const steps = base.steps.map((b, i) => {
    const l = llmPlan.steps[i];
    if (l.action !== b.action || l.target !== b.target) throw new Error(`LLM plan diverges from recording at step ${i + 1}`);
    return { ...b, id: l.id || b.id };
  });
  if (new Set(steps.map(s => s.id)).size !== steps.length) throw new Error("duplicate step ids in LLM plan");
  return { ...base, steps };
}

export function validateConnectors(steps, registry) {
  for (const s of steps) if (isConnectorTarget(s.target)) resolveTarget(registry, s.target);
}

export async function buildPlan(recording, { registry = {}, env = process.env } = {}) {
  const base = fallbackPlan(recording);
  validateConnectors(base.steps, registry);
  if (env.GEMINI_API_KEY) {
    try {
      const model = env.VERMILLION_MODEL || "gemini-helium";
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(env.GEMINI_API_KEY)}`;
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: AbortSignal.timeout(20000),
        body: JSON.stringify({
          contents: [{ role: "user", parts: [{ text:
            "Give each recorded step a short id (letters, digits, dashes). Do not change actions or targets. Return only JSON.\\n" +
            JSON.stringify(recording.steps.map(s => ({ action: s.action, target: s.target })))
          }] }],
          generationConfig: {
            responseMimeType: "application/json",
            responseSchema: {
              type: "OBJECT",
              properties: { steps: { type: "ARRAY", items: { type: "OBJECT", properties: {
                id: { type: "STRING" }, action: { type: "STRING" }, target: { type: "STRING" }
              }, required: ["id", "action", "target"] } } },
              required: ["steps"]
            }
          }
        })
      });
      if (!response.ok) throw new Error(`Gemini API ${response.status}: ${(await response.text()).slice(0, 300)}`);
      const payload = await response.json();
      const text = payload.candidates?.[0]?.content?.parts?.map(p => p.text || "").join("");
      if (!text) throw new Error("Gemini returned no plan text");
      const parsed = PlanSchema.parse(JSON.parse(text));
      return finalizePlan(parsed, recording, registry);
    } catch (e) {
      console.warn("Gemini plan rejected, using deterministic plan:", e.message);
    }
  }
  return base;
}
