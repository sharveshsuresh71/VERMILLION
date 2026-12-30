// Store uploaded files and screenshots in Neon PostgreSQL (BYTEA).
// STORAGE=neon is persistent across Render restarts and requires no external bucket.
import pg from "pg";
import fs from "node:fs/promises";
import path from "node:path";

const KIND = process.env.STORAGE || "fs";
let pool;
let tableReady;
function db() {
  if (!pool) {
    const ssl = process.env.PGSSL === "disable" ? false : { rejectUnauthorized: true };
    pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, ssl, max: 2 });
  }
  return pool;
}
async function ensureTable() {
  if (!tableReady) tableReady = db().query(`
    CREATE TABLE IF NOT EXISTS object_storage (
      storage_key TEXT PRIMARY KEY,
      content_type TEXT NOT NULL DEFAULT 'application/octet-stream',
      data BYTEA NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `);
  await tableReady;
}
function safeKey(key) {
  if (!/^[A-Za-z0-9/_.-]+$/.test(key) || key.includes("..")) throw new Error(`unsafe storage key: ${key}`);
  return key;
}
export async function putObject(key, bytes, contentType) {
  safeKey(key);
  if (KIND === "neon") {
    await ensureTable();
    await db().query(`INSERT INTO object_storage (storage_key, content_type, data)
      VALUES ($1, $2, $3) ON CONFLICT (storage_key) DO UPDATE
      SET content_type = EXCLUDED.content_type, data = EXCLUDED.data`,
      [key, contentType || "application/octet-stream", Buffer.from(bytes)]);
    return key;
  }
  const dir = process.env.STORAGE_DIR || "storage";
  const file = path.join(dir, key);
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, bytes);
  return key;
}
export async function getObject(key) {
  safeKey(key);
  if (KIND === "neon") {
    await ensureTable();
    const { rows } = await db().query(`SELECT data FROM object_storage WHERE storage_key = $1`, [key]);
    if (!rows[0]) throw Object.assign(new Error("stored object not found"), { code: "ENOENT" });
    return Buffer.from(rows[0].data);
  }
  return fs.readFile(path.join(process.env.STORAGE_DIR || "storage", key));
}
