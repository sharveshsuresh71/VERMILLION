import test from "node:test";
import assert from "node:assert";
import http from "node:http";
import { perform } from "../connectors.js";

test("non-api targets are dry-run", async () => {
  const out = await perform({ action: "fill", target: "portal.uni.edu/#name" }, "Asha");
  assert.match(out, /^dry-run fill/);
});

test("api target without base URL is dry-run", async () => {
  delete process.env.CONNECTOR_BASE_URL;
  const out = await perform({ action: "submit", target: "api:applications" });
  assert.match(out, /dry-run POST applications/);
});

test("api target posts to the real endpoint when configured", async () => {
  let got;
  const server = http.createServer((req, res) => {
    let body = ""; req.on("data", c => (body += c)); req.on("end", () => {
      got = { url: req.url, body: JSON.parse(body) }; res.writeHead(201).end("{}");
    });
  }).listen(0);
  await new Promise(r => server.once("listening", r));
  process.env.CONNECTOR_BASE_URL = `http://127.0.0.1:${server.address().port}/`;
  try {
    const out = await perform({ action: "submit", target: "api:applications" }, "x");
    assert.match(out, /sent submit to applications \(201\)/);
    assert.equal(got.url, "/applications");
    assert.equal(got.body.action, "submit");
  } finally {
    delete process.env.CONNECTOR_BASE_URL;
    server.close();
  }
});

test("api target failure throws", async () => {
  const server = http.createServer((_q, s) => s.writeHead(500).end()).listen(0);
  await new Promise(r => server.once("listening", r));
  process.env.CONNECTOR_BASE_URL = `http://127.0.0.1:${server.address().port}/`;
  try {
    await assert.rejects(perform({ action: "submit", target: "api:applications" }), /returned 500/);
  } finally {
    delete process.env.CONNECTOR_BASE_URL;
    server.close();
  }
});
