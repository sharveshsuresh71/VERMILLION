import { randomUUID } from "node:crypto";
import { pool } from "@/lib/db";
import { requireRole } from "@/lib/auth";
import { canUseTeam } from "@/lib/scope";
import { audit } from "@/lib/audit";
import { putObject } from "@/lib/storage";
export const runtime = "nodejs";

// Upload a file to a team (operator). Raw body; name in x-file-name; team in x-team-id.
// Only the file's id is ever placed in a run, and the bytes never appear in a plan or a log.
const MAX_BYTES = 10 * 1024 * 1024;
const ALLOWED = [".pdf", ".png", ".jpg", ".jpeg", ".csv", ".txt", ".docx"];

export async function POST(req) {
  const auth = await requireRole(req, "operator");
  if (auth.error) return auth.error;
  const teamId = req.headers.get("x-team-id");
  if (!(await canUseTeam(auth.user, teamId))) return Response.json({ error: "not a member of that team" }, { status: 403 });
  const name = (req.headers.get("x-file-name") || "").trim().slice(0, 200);
  const ext = name.slice(name.lastIndexOf(".")).toLowerCase();
  if (!name || !ALLOWED.includes(ext)) return Response.json({ error: `file type must be one of ${ALLOWED.join(" ")}` }, { status: 400 });
  const bytes = Buffer.from(await req.arrayBuffer());
  if (bytes.length === 0 || bytes.length > MAX_BYTES) return Response.json({ error: "file must be between 1 byte and 10 MB" }, { status: 413 });
  const id = randomUUID();
  const key = `files/${teamId}/${id}`;
  await putObject(key, bytes, req.headers.get("content-type") || "application/octet-stream");
  await pool.query(
    `INSERT INTO files (id, team_id, name, mime, size, storage_key, uploaded_by) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [id, teamId, name, req.headers.get("content-type") || "application/octet-stream", bytes.length, key, auth.user.id]);
  await audit(auth.user.id, "file.upload", id, { name, size: bytes.length });
  return Response.json({ id, name, size: bytes.length });
}
