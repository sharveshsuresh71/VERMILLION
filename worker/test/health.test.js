import { test } from "node:test";
import assert from "node:assert/strict";
import { createHealthServer, health, markTick } from "../health.js";

const fakePool = (ok) => ({ query: async () => { if (!ok) throw new Error("db down secret"); return { rows: [] }; } });
async function get(port, path, method = "GET") {
  const r = await fetch(`http://127.0.0.1:${port}${path}`, { method });
  return { status: r.status, body: await r.text() };
}
const port = () => 20000 + Math.floor(Math.random() * 20000);

test("/health is 200 even when the database is down (liveness is not coupled to the DB)", async () => {
  const p = port(); const s = await createHealthServer({ port: p, pool: fakePool(false) });
  try { assert.equal((await get(p, "/health")).status, 200); } finally { s.close(); }
});

test("/ready is 503 before the first tick, 200 after a recent tick with a healthy DB", async () => {
  health.lastTickAt = 0; health.stopping = false;
  const p = port(); const s = await createHealthServer({ port: p, pool: fakePool(true) });
  try {
    assert.equal((await get(p, "/ready")).status, 503);
    markTick();
    assert.equal((await get(p, "/ready")).status, 200);
  } finally { s.close(); }
});

test("/ready is 503 when the database fails and does not leak the error text", async () => {
  markTick();
  const p = port(); const s = await createHealthServer({ port: p, pool: fakePool(false) });
  try {
    const r = await get(p, "/ready");
    assert.equal(r.status, 503);
    assert.ok(!r.body.includes("secret"));
  } finally { s.close(); }
});

test("/ready is 503 while stopping", async () => {
  markTick(); health.stopping = true;
  const p = port(); const s = await createHealthServer({ port: p, pool: fakePool(true) });
  try { assert.equal((await get(p, "/ready")).status, 503); }
  finally { health.stopping = false; s.close(); }
});

test("no job, run or approval routes exist; non-GET is refused", async () => {
  const p = port(); const s = await createHealthServer({ port: p, pool: fakePool(true) });
  try {
    for (const path of ["/", "/runs", "/api/runs", "/tick", "/internal/tick", "/approve"]) {
      assert.equal((await get(p, path)).status, 404, path);
    }
    assert.equal((await get(p, "/health", "POST")).status, 405);
  } finally { s.close(); }
});
