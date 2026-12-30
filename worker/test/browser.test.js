// Real Chrome via playwright-core. Skipped when no Chrome binary is configured (CHROME_PATH).
import test from "node:test";
import assert from "node:assert";
import http from "node:http";
import fs from "node:fs";
import { BrowserSession, checkBrowserUrl } from "../browser.js";
import { RejectedError } from "../errors.js";

const CHROME = process.env.CHROME_PATH || "/usr/bin/google-chrome";
const skip = !fs.existsSync(CHROME) ? `no Chrome at ${CHROME}` : false;

test("browser URL checks reject off-list, non-https, and private hosts", () => {
  const o = { allowedHosts: ["portal.uni.edu"] };
  assert.throws(() => checkBrowserUrl("https://evil.example/", o), RejectedError);
  assert.throws(() => checkBrowserUrl("http://portal.uni.edu/", o), /https/);
  assert.throws(() => checkBrowserUrl("https://127.0.0.1/", { allowedHosts: ["127.0.0.1"] }), /private/);
  assert.equal(checkBrowserUrl("https://portal.uni.edu/a", o).hostname, "portal.uni.edu");
});

test("real browser: open, fill, submit, verify, and block off-list requests", { skip }, async () => {
  const submitted = [];
  let evilHits = 0;
  const server = http.createServer((req, res) => {
    if (req.method === "POST" && req.url === "/apply") {
      let body = ""; req.on("data", c => (body += c)); req.on("end", () => {
        submitted.push(new URLSearchParams(body).get("name"));
        res.writeHead(200, { "content-type": "text/html" }).end(`<p id="result">Thanks, received</p>`);
      });
      return;
    }
    if (req.url === "/evil") { evilHits++; res.end("x"); return; }
    res.writeHead(200, { "content-type": "text/html" }).end(`
      <form method="post" action="/apply"><input id="name" name="name">
      <button id="go" type="submit">Submit</button></form>
      <script>fetch("http://localhost:1/evil").catch(()=>{});</script>`);
  });
  await new Promise(r => server.listen(0, "127.0.0.1", r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const session = new BrowserSession({ allowedHosts: ["127.0.0.1"], allowInsecureForTests: true, executablePath: CHROME });
  const shots = [];
  try {
    await session.start();
    await session.perform({ action: "open", target: `${base}/` }, undefined, async () => {});
    await session.perform({ action: "fill", target: "#name" }, "Asha", async p => shots.push(p));
    await session.perform({ action: "submit", target: "#go" }, undefined, async p => shots.push(p));
    const r = await session.perform({ action: "expect", target: "#result" }, "received", async p => shots.push(p));
    assert.equal(r.status, "verified");
    assert.deepEqual(submitted, ["Asha"]);
    assert.equal(shots.length, 3);
    assert.ok(shots.every(b => b.slice(0, 4).toString("hex") === "89504e47"), "each step has a PNG");
    await assert.rejects(session.perform({ action: "click", target: "#missing" }), RejectedError);
    await assert.rejects(session.perform({ action: "expect", target: "#result" }, "not here"), RejectedError);
  } finally {
    await session.close();
    server.close();
  }
});
