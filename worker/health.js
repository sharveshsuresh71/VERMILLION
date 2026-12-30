import http from "node:http";

// Read-only HTTP surface for platforms that require a listening port (Render Free Web Services).
// It NEVER runs jobs and exposes no job, run or approval data. Only the two probes below exist;
// every other path returns 404. The job engine runs in the same process, unchanged.
export const health = { startedAt: Date.now(), lastTickAt: 0, stopping: false };

export function markTick() { health.lastTickAt = Date.now(); }

export function createHealthServer({ port, pool, staleMs = 120_000 }) {
  const server = http.createServer(async (req, res) => {
    if (req.method !== "GET") { res.writeHead(405, { allow: "GET" }).end(); return; }
    if (req.url === "/health") {
      // Liveness: the process is up. Does not touch the database, so a DB blip cannot restart the service.
      res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ ok: true }));
      return;
    }
    if (req.url === "/ready") {
      // Readiness: the database answers and the job loop ticked recently. Errors are not echoed.
      let dbOk = false;
      try { await pool.query("SELECT 1"); dbOk = true; } catch { dbOk = false; }
      const loopOk = health.lastTickAt > 0 && Date.now() - health.lastTickAt < staleMs;
      const ready = dbOk && loopOk && !health.stopping;
      res.writeHead(ready ? 200 : 503, { "content-type": "application/json" })
         .end(JSON.stringify({ ready, database: dbOk, loop: loopOk, stopping: health.stopping }));
      return;
    }
    res.writeHead(404).end();
  });
  server.requestTimeout = 10_000;
  server.headersTimeout = 10_000;
  return new Promise(resolve => server.listen(port, "0.0.0.0", () => resolve(server)));
}
