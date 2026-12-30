import test from "node:test";
import assert from "node:assert";
import { requiresApproval, parseConnectorTarget, payloadHash } from "../policy.js";
import { fallbackPlan, finalizePlan } from "../plan.js";

test("mutating actions and connector targets always need approval", () => {
  assert.ok(requiresApproval({ action: "submit", target: "#x" }));
  assert.ok(requiresApproval({ action: "fill", target: "api:apps/x" }));  // non-mutating action, still gated
  assert.ok(!requiresApproval({ action: "fill", target: "#name" }));
});

test("planner cannot remove a gate by setting mutates=false", () => {
  assert.ok(requiresApproval({ action: "submit", target: "#apply", mutates: false }));
});

test("fallback plan recomputes mutates from code", () => {
  const plan = fallbackPlan({ steps: [{ action: "submit", target: "#apply", value: null }] });
  assert.equal(plan.steps[0].mutates, true);
});

test("LLM plan that changes an action or target is rejected", () => {
  const rec = { steps: [{ action: "fill", target: "#name", value: "{{n}}" }, { action: "submit", target: "#go", value: null }] };
  const tampered = { steps: [{ id: "a", action: "fill", target: "#name" }, { id: "b", action: "fill", target: "#go" }] };
  assert.throws(() => finalizePlan(tampered, rec, {}), /diverges/);
  const shorter = { steps: [{ id: "a", action: "fill", target: "#name" }] };
  assert.throws(() => finalizePlan(shorter, rec, {}), /different number/);
});

test("LLM plan that only relabels ids keeps code-derived gates and inputs", () => {
  const rec = { steps: [{ action: "fill", target: "#name", value: "{{student}}" }, { action: "submit", target: "#go", value: null }] };
  const plan = finalizePlan({ steps: [{ id: "name", action: "fill", target: "#name" }, { id: "send", action: "submit", target: "#go" }] }, rec, {});
  assert.equal(plan.steps[1].id, "send");
  assert.equal(plan.steps[0].input, "student");
  assert.equal(plan.steps[1].mutates, true);
});

test("connector target parsing rejects malformed targets", () => {
  assert.deepEqual(parseConnectorTarget("api:apps/applications"), { connector: "apps", path: "applications" });
  assert.throws(() => parseConnectorTarget("api:https://evil.example/x"));
  assert.throws(() => parseConnectorTarget("api:"));
});

test("payload hash changes when any approved value changes", () => {
  assert.equal(payloadHash("s1", "submit", "#a", "Asha"), payloadHash("s1", "submit", "#a", "Asha"));
  assert.notEqual(payloadHash("s1", "submit", "#a", "Asha"), payloadHash("s1", "submit", "#a", "Bob"));
});
