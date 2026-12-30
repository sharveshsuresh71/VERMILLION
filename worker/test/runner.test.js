import test from "node:test";
import assert from "node:assert";
import { runSteps, missingInputs } from "../runner.js";
import { fallbackPlan } from "../plan.js";
import { payloadHash } from "../policy.js";

const okPerform = async () => ({ status: "sent", detail: "ok" });
const rec = { steps: [
  { action: "open", target: "portal.example.edu", value: null },
  { action: "fill", target: "#name", value: "{{student_name}}" },
  { action: "submit", target: "#apply", value: null },
]};

test("run pauses at a gated step and reports what it needs approved", async () => {
  const plan = fallbackPlan(rec);
  const logs = [];
  const r = await runSteps(plan.steps, { student_name: "Asha" }, { perform: okPerform, onLog: async e => logs.push(e) });
  assert.equal(r.status, "awaiting_approval");
  assert.equal(r.cursor, 2);
  assert.equal(r.pending.stepId, "s3");
  assert.equal(r.pending.value, null);
});

test("resume with approval completes without repeating earlier steps or log lines", async () => {
  const plan = fallbackPlan(rec);
  const inputs = { student_name: "Asha" };
  const logs = [];
  const performed = [];
  const perform = async (s) => { performed.push(s.id); return { status: "sent", detail: s.id }; };
  const onLog = async e => logs.push(`${e.step}:${e.status}`);
  const first = await runSteps(plan.steps, inputs, { perform, onLog });
  const hash = first.pending.payloadHash;
  const second = await runSteps(plan.steps, inputs, {
    startIndex: first.cursor, approvals: new Map([["s3", hash]]), perform, onLog,
  });
  assert.equal(second.status, "done");
  assert.deepEqual(performed, ["s1", "s2", "s3"]);                      // each step performed exactly once
  assert.deepEqual(logs, ["s1:sent", "s2:sent", "s3:awaiting_approval", "s3:sent", "done:ok"]);
});

test("one approval does not unlock a second mutating step", async () => {
  const steps = [
    { id: "a", action: "submit", target: "#x", mutates: true },
    { id: "b", action: "pay", target: "#y", mutates: true },
  ];
  const h = payloadHash("a", "submit", "#x", null);
  const r = await runSteps(steps, {}, { approvals: new Map([["a", h]]), perform: okPerform, onLog: async () => {} });
  assert.equal(r.status, "awaiting_approval");
  assert.equal(r.pending.stepId, "b");
  assert.equal(r.cursor, 1);
});

test("approval is bound to the exact value the approver saw", async () => {
  const plan = fallbackPlan(rec);
  const approvedForAsha = payloadHash("s3", "submit", "#apply", null);
  const r = await runSteps(plan.steps, { student_name: "Asha" }, {
    startIndex: 2, approvals: new Map([["s3", approvedForAsha]]), perform: okPerform, onLog: async () => {},
  });
  assert.equal(r.status, "done");
  // Same step id, different hash: an approval for another payload must not count.
  const wrong = await runSteps([{ id: "s3", action: "fill", target: "api:a/x", input: "name" }], { name: "Bob" }, {
    approvals: new Map([["s3", payloadHash("s3", "fill", "api:a/x", "Asha")]]), perform: okPerform, onLog: async () => {},
  });
  assert.equal(wrong.status, "awaiting_approval");
});

test("missing input blocks the run before any step executes", async () => {
  const plan = fallbackPlan(rec);
  let performed = 0;
  const r = await runSteps(plan.steps, {}, { perform: async () => { performed++; return { status: "sent" }; }, onLog: async () => {} });
  assert.equal(r.status, "failed");
  assert.equal(performed, 0);
  assert.deepEqual(missingInputs(plan.steps, { student_name: "  " }), ["student_name"]);
});

test("a failing perform does not mark earlier steps as re-runnable", async () => {
  const steps = [{ id: "a", action: "open", target: "x" }, { id: "b", action: "open", target: "y" }];
  const log = [];
  await assert.rejects(runSteps(steps, {}, {
    perform: async (s) => { if (s.id === "b") throw new Error("boom"); return { status: "dry-run" }; },
    onLog: async e => log.push(e.step), onProgress: () => {},
  }), /boom/);
  assert.deepEqual(log, ["a"]);
});

test("an unknown outcome stops the run for review instead of retrying", async () => {
  const { UnknownOutcomeError } = await import("../errors.js");
  const steps = [{ id: "a", action: "open", target: "x" }, { id: "b", action: "submit", target: "api:apps/x" }];
  const h = payloadHash("b", "submit", "api:apps/x", null);
  const r = await runSteps(steps, {}, {
    approvals: new Map([["b", h]]),
    perform: async (s) => { if (s.id === "b") throw new UnknownOutcomeError("timed out"); return { status: "dry-run" }; },
    onLog: async () => {},
  });
  assert.equal(r.status, "needs_review");
  assert.equal(r.cursor, 1);
});

test("a shutdown request stops between steps and reports the cursor to resume from", async () => {
  const steps = [{ id: "a", action: "open", target: "x" }, { id: "b", action: "open", target: "y" }];
  let stop = false;
  const r = await runSteps(steps, {}, {
    perform: async () => { stop = true; return { status: "dry-run" }; },
    shouldStop: () => stop, onLog: async () => {},
  });
  assert.equal(r.status, "interrupted");
  assert.equal(r.cursor, 1);
});

test("a definite rejection fails the run at that step", async () => {
  const { RejectedError } = await import("../errors.js");
  const steps = [{ id: "a", action: "open", target: "x" }];
  const r = await runSteps(steps, {}, { perform: async () => { throw new RejectedError("422"); }, onLog: async () => {} });
  assert.equal(r.status, "failed");
});
