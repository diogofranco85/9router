import { createCipheriv, createDecipheriv, createHmac, randomBytes, scryptSync } from "node:crypto";

const DEFAULT_SECRET = "endpoint-proxy-api-key-secret";
const IV_BYTES = 12;
const KEY_BYTES = 32;

function secretOf(secret) {
  return String(secret || process.env.API_KEY_SECRET || DEFAULT_SECRET);
}

function aesKey(secret) {
  return scryptSync(secretOf(secret), "9router-api-key", KEY_BYTES);
}

export function hashApiKey(plain, secret) {
  return createHmac("sha256", secretOf(secret)).update(String(plain || "")).digest("hex");
}

export function encryptApiKey(plain, secret) {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv("aes-256-gcm", aesKey(secret), iv);
  const encrypted = Buffer.concat([cipher.update(String(plain || ""), "utf8"), cipher.final()]);
  return Buffer.concat([iv, encrypted, cipher.getAuthTag()]).toString("base64");
}

export function decryptApiKey(payload, secret) {
  const raw = Buffer.from(String(payload || ""), "base64");
  if (raw.length < IV_BYTES + 16) throw new Error("Invalid encrypted API key");
  const iv = raw.subarray(0, IV_BYTES);
  const tag = raw.subarray(raw.length - 16);
  const encrypted = raw.subarray(IV_BYTES, raw.length - 16);
  const decipher = createDecipheriv("aes-256-gcm", aesKey(secret), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(encrypted), decipher.final()]).toString("utf8");
}

export function maskApiKey(key) {
  if (!key || typeof key !== "string") return null;
  const trimmed = key.trim();
  if (trimmed.length <= 12) return `${trimmed.charAt(0)}***`;
  return `${trimmed.slice(0, 8)}***${trimmed.slice(-4)}`;
}

export function publicApiKeyView(record = {}) {
  const { key, keyEncrypted, keyHash, ...rest } = record;
  return {
    ...rest,
    masked: record.keyPrefix || record.masked || maskApiKey(typeof key === "string" && !/^[0-9a-f]{64}$/.test(key) ? key : ""),
  };
}
