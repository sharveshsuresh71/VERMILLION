import test, { after } from "node:test";
import assert from "node:assert";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { pool } from "../index.js";
import { dispatchPending } from "../notify.js";
import { putObject, getObject } from "../storage.js";

const skip = !process.env.DATABASE_URL;
after(() => pool.end());

test("storage round trip (local driver) and rejects unsafe keys", async () => {
  process.env.STORAGE = "fs";
  process.env.STORAGE_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "vst-"));
  await putObject("screens/a/b.png", Buffer.from([1, 2, 3]), "image/png");
  assert.deepEqual([...(await getObject("screens/a/b.png"))], [1, 2, 3]);
  await assert.rejects(putObject("../etc/passwd", Buffer.from("x")), /unsafe/);
});

test("notifications: failed delivery is retried later, success is recorded once", { skip }, async () => {
  process.env.SLACK_WEBHOOK_URL = "https://hooks.example/test";
  const id = (await pool.query(`INSERT INTO notifications (kind, message) VALUES ('test', 'Run needs approval.') RETURNING id`)).rows[0].id;
  const failing = async () => new Response("down", { status: 500 });
  await dispatchPending(pool, failing);
  let row = (await pool.query(`SELECT sent_at, attempts, last_error FROM notifications WHERE id = $1`, [id])).rows[0];
  assert.equal(row.sent_at, null);
  assert.equal(row.attempts, 1);
  assert.match(row.last_error, /slack 500/);

  const seen = [];
  const ok = async (url, init) => { seen.push(JSON.parse(init.body).text); return new Response("ok", { status: 200 }); };
  assert.ok((await dispatchPending(pool, ok)) >= 1);
  await dispatchPending(pool, ok);
  row = (await pool.query(`SELECT sent_at FROM notifications WHERE id = $1`, [id])).rows[0];
  assert.ok(row.sent_at);
  assert.equal(seen.filter(t => t.includes("Run needs approval.")).length, 1, "sent once, not re-sent after success");
  assert.ok(seen[0].includes("/inbox"));
  delete process.env.SLACK_WEBHOOK_URL;
});
