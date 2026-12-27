import pg from "pg";
const globalForPg = globalThis;
export const pool = globalForPg.__pool ?? (globalForPg.__pool = new pg.Pool({ connectionString: process.env.DATABASE_URL }));
