// Object storage for screenshots and uploaded files.
//   STORAGE=s3  (production): any S3-compatible bucket (S3_BUCKET, S3_REGION, S3_ENDPOINT optional,
//                              AWS credentials from the usual environment variables)
//   STORAGE=fs  (local development and tests): files under STORAGE_DIR
import fs from "node:fs/promises";
import path from "node:path";

const KIND = process.env.STORAGE || "fs";

let s3;
async function s3client() {
  if (!s3) {
    const { S3Client } = await import("@aws-sdk/client-s3");
    s3 = new S3Client({ region: process.env.S3_REGION || "auto", endpoint: process.env.S3_ENDPOINT || undefined, forcePathStyle: !!process.env.S3_ENDPOINT });
  }
  return s3;
}

function safeKey(key) {
  if (!/^[A-Za-z0-9/_.-]+$/.test(key) || key.includes("..")) throw new Error(`unsafe storage key: ${key}`);
  return key;
}

export async function putObject(key, bytes, contentType) {
  safeKey(key);
  if (KIND === "s3") {
    const { PutObjectCommand } = await import("@aws-sdk/client-s3");
    await (await s3client()).send(new PutObjectCommand({ Bucket: process.env.S3_BUCKET, Key: key, Body: bytes, ContentType: contentType }));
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
  if (KIND === "s3") {
    const { GetObjectCommand } = await import("@aws-sdk/client-s3");
    const out = await (await s3client()).send(new GetObjectCommand({ Bucket: process.env.S3_BUCKET, Key: key }));
    return Buffer.from(await out.Body.transformToByteArray());
  }
  return fs.readFile(path.join(process.env.STORAGE_DIR || "storage", key));
}
