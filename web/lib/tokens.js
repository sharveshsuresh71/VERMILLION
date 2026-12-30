import { createHash, randomBytes } from "node:crypto";
export const TOKEN_PREFIX = "vtk_";
export const hashToken = t => createHash("sha256").update(t).digest("hex");
export const newToken = () => TOKEN_PREFIX + randomBytes(32).toString("base64url");
