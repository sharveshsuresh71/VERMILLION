import pg from "pg";
// Neon requires TLS. PGSSL=disable is for a local Postgres only.
const globalForPg = globalThis;
const ssl = process.env.PGSSL === "disable" ? false : { rejectUnauthorized: true };
export const pool = globalForPg.__pool ?? (globalForPg.__pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL, ssl, max: 5,
}));
