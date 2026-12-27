import test from "node:test";
import assert from "node:assert";
import { runSteps } from "../runner.js";
import { fallbackPlan } from "../plan.js";

const rec = { steps: [
  { action: "open", target: "portal.example.edu", value: null },
  { action: "fill", target: "#name", value: "{{student_name}}" },
  { action: "submit", target: "#apply", value: null },
]};

test("fallback plan marks submit as mutating and finds inputs", () => {
  const plan = fallbackPlan(rec);
  assert.deepEqual(plan.inputs, ["student_name"]);
  assert.equal(plan.steps[2].mutates, true);
});

test("run pauses at mutating step until approved", async () => {
  const plan = fallbackPlan(rec);
  const logs = [];
  const onLog = async (e) => logs.push(e);
  const pending = await runSteps(plan.steps, { student_name: "Asha" }, { onLog, approved: false });
  assert.equal(pending, "awaiting_approval");
  const done = await runSteps(plan.steps, { student_name: "Asha" }, { onLog, approved: true });
  assert.equal(done, "done");
});
