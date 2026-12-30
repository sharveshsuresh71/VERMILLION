// Applies db/schema.sql (baseline) then db/migrations/*.sql in order. Each file runs once.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "db");
const ssl = process.env.PGSSL === "disable" ? false : { rejectUnauthorized: true };
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, ssl });

const files = [
  path.join(root, "schema.sql"),
  ...fs.readdirSync(path.join(root, "migrations")).filter(f => f.endsWith(".sql")).sort()
    .map(f => path.join(root, "migrations", f)),
];

const client = await pool.connect();
try {
  await client.query(`CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT now())`);
  for (const file of files) {
    const name = path.basename(file);
    const { rowCount } = await client.query(`SELECT 1 FROM schema_migrations WHERE name = $1`, [name]);
    if (rowCount) continue;
    await client.query("BEGIN");
    try {
      await client.query(fs.readFileSync(file, "utf8"));
      await client.query(`INSERT INTO schema_migrations (name) VALUES ($1)`, [name]);
      await client.query("COMMIT");
      console.log("applied", name);
    } catch (e) {
      await client.query("ROLLBACK");
      throw new Error(`${name} failed: ${e.message}`);
    }
  }
  console.log("migrations up to date");
} finally {
  client.release();
  await pool.end();
}
