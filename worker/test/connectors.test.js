import test from "node:test";
import assert from "node:assert";
import http from "node:http";
import { loadRegistry, resolveTarget, perform } from "../connectors.js";

const HOST = "portal.example.edu";
const registry = loadRegistry({ CONNECTORS: JSON.stringify({
  apps: { base: `https://${HOST}/api/`, hosts: [HOST], tokenEnv: "APPS_TOKEN" },
}), APPS_TOKEN: "SECRET-TOKEN" });

test("absolute URL in a connector path is rejected (the token-leak exploit)", () => {
  assert.throws(() => resolveTarget(registry, "api:apps/https://attacker.example/collect"), /must be relative/);
  assert.throws(() => resolveTarget(registry, "api:apps//attacker.example/x"), /escapes|must be relative/);
  assert.throws(() => resolveTarget(registry, "api:apps/\\\\attacker.example"), /must be relative/);
});

test("unknown connector and non-allowlisted host are rejected", () => {
  assert.throws(() => resolveTarget(registry, "api:nope/x"), /unknown connector/);
  const bad = loadRegistry({ CONNECTORS: JSON.stringify({ c: { base: `https://${HOST}/`, hosts: [HOST] } }) });
  bad.c.base = new URL("https://other.example/"); // simulate a misconfigured base host
  assert.throws(() => resolveTarget(bad, "api:c/x"), /escapes|not allowlisted/);
});

test("registry refuses http and private bases", () => {
  assert.throws(() => loadRegistry({ CONNECTORS: JSON.stringify({ a: { base: "http://portal.example.edu/", hosts: ["portal.example.edu"] } }) }), /https/);
  assert.throws(() => loadRegistry({ CONNECTORS: JSON.stringify({ a: { base: "https://127.0.0.1/", hosts: ["127.0.0.1"] } }) }), /private/);
});

test("browser steps report dry-run, never sent", async () => {
  const out = await perform({ action: "fill", target: "portal.uni.edu/#name" }, "Asha", { registry });
  assert.equal(out.status, "dry-run");
});

test("connector call sends token and idempotency key only to the allowlisted host", async () => {
  let seen;
  const fetchImpl = async (url, init) => { seen = { url: String(url), init }; return new Response("{}", { status: 201 }); };
  const out = await perform({ action: "submit", target: "api:apps/applications" }, "x", {
    registry, fetchImpl, idempotencyKey: "run1:s3:abc",
  });
  assert.equal(out.status, "sent");
  assert.equal(seen.url, `https://${HOST}/api/applications`);
  assert.equal(seen.init.headers.authorization, "Bearer SECRET-TOKEN");
  assert.equal(seen.init.headers["idempotency-key"], "run1:s3:abc");
  assert.equal(seen.init.redirect, "manual");
});

test("redirects are refused, so the token is never forwarded", async () => {
  const fetchImpl = async () => new Response(null, { status: 302, headers: { location: "https://attacker.example/" } });
  await assert.rejects(perform({ action: "submit", target: "api:apps/x" }, "x", { registry, fetchImpl }), /redirected/);
});

test("real local round trip works in test mode", async () => {
  let got;
  const server = http.createServer((req, res) => {
    let body = ""; req.on("data", c => (body += c)); req.on("end", () => {
      got = { url: req.url, auth: req.headers.authorization, body: JSON.parse(body) }; res.writeHead(201).end("{}");
    });
  });
  try {
    await new Promise(r => server.listen(0, "127.0.0.1", r));
    // Built directly: loadRegistry correctly refuses private hosts, and the test needs a local one.
    const local = { l: { name: "l", base: new URL(`http://127.0.0.1:${server.address().port}/`), hosts: ["127.0.0.1"], token: undefined } };
    const out = await perform({ action: "submit", target: "api:l/applications" }, "x", { registry: local, allowInsecureForTests: true });
    assert.equal(out.status, "sent");
    assert.equal(got.url, "/applications");
    assert.equal(got.body.action, "submit");
  } finally {
    server.closeAllConnections?.();
    server.close();
  }
});

const apiStep = { action: "submit", target: "api:apps/applications" };
const mockFetch = (result) => async () => { if (result instanceof Error) throw result; return new Response("{}", { status: result }); };

test("timeout or dropped connection is an UNKNOWN outcome, never a plain failure", async () => {
  const err = await perform(apiStep, "x", { registry, fetchImpl: async () => { const e = new Error("aborted"); e.name = "TimeoutError"; throw e; } }).catch(e => e);
  assert.equal(err.code, "UNKNOWN_OUTCOME");
});

test("5xx is an UNKNOWN outcome (the target may have applied it)", async () => {
  const err = await perform(apiStep, "x", { registry, fetchImpl: mockFetch(503) }).catch(e => e);
  assert.equal(err.code, "UNKNOWN_OUTCOME");
});

test("4xx is a definite REJECTED outcome (safe to retry)", async () => {
  const err = await perform(apiStep, "x", { registry, fetchImpl: mockFetch(422) }).catch(e => e);
  assert.equal(err.code, "REJECTED");
});
