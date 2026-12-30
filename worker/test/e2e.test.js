// End to end through the real worker: a local HTTPS form in Chrome, a file upload, a gated submit,
// per-step approval, a resume, and a rerun that must not submit again.
// Needs DATABASE_URL (migrated), CHROME_PATH, and openssl. Skipped otherwise.
import test, { after, before } from "node:test";
import assert from "node:assert";
import http from "node:http";
import https from "node:https";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { execFileSync } from "node:child_process";

const CHROME = process.env.CHROME_PATH || "/usr/bin/google-chrome";
const skip = !process.env.DATABASE_URL ? "no DATABASE_URL" : !fs.existsSync(CHROME) ? `no Chrome at ${CHROME}` : false;

// Test-only settings, set before the worker module loads.
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "vtest-e2e-"));
process.env.VERMILION_TEST_LOCAL = "1";
process.env.BROWSER_ENABLED = "1";
process.env.BROWSER_ALLOWED_HOSTS = "127.0.0.1";
process.env.CHROME_PATH = CHROME;
process.env.STORAGE = "fs";
process.env.STORAGE_DIR = path.join(tmp, "storage");

let submissions = [];
let server;
let base;
let pool, mod;

before(async () => {
  if (skip) return;
  // Self-signed certificate for 127.0.0.1.
  execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", path.join(tmp, "k.pem"),
    "-out", path.join(tmp, "c.pem"), "-days", "1", "-subj", "/CN=127.0.0.1", "-addext", "subjectAltName=IP:127.0.0.1"], { stdio: "ignore" });
  server = https.createServer({ key: fs.readFileSync(path.join(tmp, "k.pem")), cert: fs.readFileSync(path.join(tmp, "c.pem")) }, (req, res) => {
    if (req.method === "POST" && req.url === "/apply") {
      let body = "";
      req.on("data", c => (body += c));
      req.on("end", () => {
        submissions.push({ hasFile: body.includes("hello-upload"), hasName: body.includes("Asha") });
        res.writeHead(200, { "content-type": "text/html" }).end(`<p id="result">Thanks, received</p>`);
      });
      return;
    }
    res.writeHead(200, { "content-type": "text/html" }).end(`
      <form method="post" action="/apply" enctype="multipart/form-data">
        <input id="name" name="name">
        <input id="doc" name="doc" type="file">
        <button id="go" type="submit">Submit</button>
      </form>`);
  });
  await new Promise(r => server.listen(0, "127.0.0.1", r));
  base = `https://127.0.0.1:${server.address().port}`;
  mod = await import("../index.js");
  ({ pool } = mod);
  process.env.DATABASE_URL = process.env.DATABASE_URL;
});

after(async () => {
  if (skip) return;
  server?.close();
  await pool?.end();
  fs.rmSync(tmp, { recursive: true, force: true });
});

test("browser workflow with an upload: gated submit, approval, resume, and no resubmit on rerun", { skip }, async () => {
  const { fallbackPlan } = await import("../plan.js");
  const { putObject } = await import("../storage.js");
  const steps = [
    { action: "open", target: `${base}/`, value: null },
    { action: "fill", target: "#name", value: "{{who}}" },
    { action: "upload", target: "#doc", value: "{{doc}}" },
    { action: "submit", target: "#go", value: null },
  ];
  const recId = crypto.randomUUID();
  const plan = fallbackPlan({ steps });
  await pool.query(`INSERT INTO recordings (id, title, steps, status, plan, team_id) VALUES ($1, 'e2e', $2, 'planned', $3, '00000000-0000-0000-0000-000000000001')`,
    [recId, JSON.stringify(steps), JSON.stringify(plan)]);

  // An uploaded file, stored the same way the web app stores it.
  const fileId = crypto.randomUUID();
  const key = `files/default/${fileId}`;
  await putObject(key, Buffer.from("hello-upload"), "text/plain");
  await pool.query(`INSERT INTO files (id, team_id, name, mime, size, storage_key) VALUES ($1, '00000000-0000-0000-0000-000000000001', 'form.txt', 'text/plain', 12, $2)`, [fileId, key]);

  const approver = (await pool.query(`INSERT INTO users (email, role) VALUES ($1, 'approver') RETURNING id`, [`e2e-${recId}@test.local`])).rows[0].id;
  const runId = crypto.randomUUID();
  const inputs = { who: "Asha", doc: fileId };
  await pool.query(`INSERT INTO runs (id, recording_id, inputs, status) VALUES ($1, $2, $3, 'queued')`, [runId, recId, JSON.stringify(inputs)]);

  // Approve whatever the run is waiting on, then resume, until it is done or stuck.
  async function driveToEnd(id) {
    for (let guard = 0; guard < 10; guard++) {
      await mod.executeQueued();
      const { rows: [r] } = await pool.query(`SELECT status, pending_approval FROM runs WHERE id = $1`, [id]);
      if (r.status !== "awaiting_approval") return r;
      await pool.query(`INSERT INTO approvals (run_id, step_id, payload_hash, approved_by) VALUES ($1, $2, $3, $4)`,
        [id, r.pending_approval.stepId, r.pending_approval.payloadHash, approver]);
      await pool.query(`UPDATE runs SET status = 'queued', pending_approval = NULL WHERE id = $1`, [id]);
    }
    throw new Error("run did not finish");
  }

  const first = await driveToEnd(runId);
  assert.equal(first.status, "done");
  // The click reports success before the server has necessarily finished receiving the POST.
  for (let t = 0; t < 50 && submissions.length === 0; t++) await new Promise(r => setTimeout(r, 100));
  assert.equal(submissions.length, 1, "submitted exactly once");
  assert.ok(submissions[0].hasName, "typed value reached the form");
  assert.ok(submissions[0].hasFile, "uploaded file reached the form");

  const { rows: [{ count: shots }] } = await pool.query(`SELECT count(*) FROM screenshots WHERE run_id = $1`, [runId]);
  assert.ok(Number(shots) >= 3, "screenshots stored per browser step");
  const { rows: [shot] } = await pool.query(`SELECT storage_key FROM screenshots WHERE run_id = $1 LIMIT 1`, [runId]);
  assert.ok(fs.existsSync(path.join(process.env.STORAGE_DIR, shot.storage_key)), "screenshot exists in storage");

  const { rows: [note] } = await pool.query(`SELECT message FROM notifications WHERE run_id = $1 ORDER BY id LIMIT 1`, [runId]);
  assert.ok(note && /approval/.test(note.message) && !/Asha/.test(note.message), "notification names the step, not the values");

  // Rerun with the same inputs: the submit was already sent, so the ledger must block a second one.
  const rerunId = crypto.randomUUID();
  await pool.query(`INSERT INTO runs (id, recording_id, inputs, status) VALUES ($1, $2, $3, 'queued')`, [rerunId, recId, JSON.stringify(inputs)]);
  const again = await driveToEnd(rerunId);
  assert.equal(again.status, "done");
  assert.equal(submissions.length, 1, "rerun did not submit again");
  const { rows: [{ log }] } = await pool.query(`SELECT run_log AS log FROM runs WHERE id = $1`, [rerunId]);
  assert.ok(log.some(e => e.status === "deduplicated"), "rerun logged the step as already sent");
});
