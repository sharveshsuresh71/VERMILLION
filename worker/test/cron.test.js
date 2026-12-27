import test from "node:test";
import assert from "node:assert";
import { cronDue } from "../cron.js";

test("weekday 08:00 matches Monday 8:00", () => {
  const mon8 = new Date(2026, 11, 28, 8, 0); // Mon 28 Dec 2026
  assert.ok(cronDue("0 8 * * 1", mon8));
});

test("does not match other times or days", () => {
  assert.ok(!cronDue("0 8 * * 1", new Date(2026, 11, 28, 9, 0)));
  assert.ok(!cronDue("0 8 * * 1", new Date(2026, 11, 29, 8, 0)));
});
