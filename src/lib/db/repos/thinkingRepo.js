import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { DATA_DIR } from "../../dataDir.js";
import { getPrisma } from "../client.js";
import { asJson } from "../helpers/dates.js";
import { upsertKv } from "../helpers/kvStore.js";
import { THINKING_LIMITS } from "../../../../open-sse/config/runtimeConfig.js";

const {
  ttlMs: TTL_MS, cleanupMs: CLEANUP_MS, maxRows: MAX_ROWS, maxBytes: MAX_BYTES,
  entryBytes: MAX_ITEM_BYTES,
} = THINKING_LIMITS;
const ALGORITHM = "aes-256-gcm";
const KEY_BYTES = 32;
const IV_BYTES = 12;
const TAG_BYTES = 16;
const KEY_FILE = path.join(DATA_DIR, "auth", "thinking-cache.key");
const SCOPE = "thinkingCache";
let secret;
let warned = false;
let hydrated = false;
let hydratePromise = null;

const memory = new Map();

function keyMaterial() {
  if (secret) return secret;
  fs.mkdirSync(path.dirname(KEY_FILE), { recursive: true, mode: 0o700 });
  if (!fs.existsSync(KEY_FILE)) {
    try {
      fs.writeFileSync(KEY_FILE, randomBytes(KEY_BYTES), { flag: "wx", mode: 0o600 });
    } catch (error) {
      if (error.code !== "EEXIST") throw error;
    }
  }
  const key = fs.readFileSync(KEY_FILE);
  if (key.length !== KEY_BYTES) throw new Error("Invalid local cache key");
  secret = key;
  return key;
}

function cacheKey(kind, id) {
  return createHash("sha256").update(JSON.stringify([kind, id])).digest("hex");
}

function warnUnavailable() {
  if (warned) return;
  warned = true;
  console.warn("[THINKING] Local replay storage unavailable; skipping cached thinking");
}

function decryptEntry(key, entry) {
  const data = Buffer.from(entry.payload, "base64");
  const decipher = createDecipheriv(ALGORITHM, keyMaterial(), data.subarray(0, IV_BYTES));
  decipher.setAAD(Buffer.from(`${key}:${entry.expiresAt}`));
  decipher.setAuthTag(data.subarray(-TAG_BYTES));
  const plaintext = Buffer.concat([decipher.update(data.subarray(IV_BYTES, -TAG_BYTES)), decipher.final()]);
  return JSON.parse(plaintext.toString("utf8"));
}

async function persist(key, entry) {
  const prisma = await getPrisma();
  if (!entry) {
    await prisma.kv.deleteMany({ where: { scope: SCOPE, key } });
    return;
  }
  await upsertKv(prisma, SCOPE, key, entry);
}

async function hydrate() {
  if (hydrated) return;
  if (hydratePromise) return hydratePromise;
  hydratePromise = (async () => {
    try {
      const prisma = await getPrisma();
      const rows = await prisma.kv.findMany({ where: { scope: SCOPE } });
      const now = Date.now();
      for (const row of rows) {
        const entry = asJson(row.value);
        if (!entry || !Number.isSafeInteger(entry.expiresAt) || entry.expiresAt <= now) continue;
        if (!memory.has(row.key)) memory.set(row.key, entry);
      }
    } catch {
      warnUnavailable();
    } finally {
      hydrated = true;
    }
  })();
  return hydratePromise;
}

void hydrate();

export function readThinking(kind, id) {
  if (!id) return null;
  try {
    const key = cacheKey(kind, id);
    const entry = memory.get(key);
    if (!entry) return null;
    if (entry.expiresAt <= Date.now() || entry.sizeBytes > MAX_ITEM_BYTES) {
      memory.delete(key);
      return null;
    }
    return decryptEntry(key, entry);
  } catch {
    warnUnavailable();
    return null;
  }
}

function prune(now) {
  for (const [key, entry] of memory) {
    if (entry.expiresAt <= now) memory.delete(key);
  }
  let bytes = 0;
  for (const entry of memory.values()) bytes += entry.sizeBytes || 0;
  if (memory.size <= MAX_ROWS && bytes <= MAX_BYTES) return;

  const ordered = [...memory.entries()].sort((a, b) => b[1].expiresAt - a[1].expiresAt);
  let kept = 0;
  let keptBytes = 0;
  const dropped = [];
  for (const [key, entry] of ordered) {
    kept += 1;
    keptBytes += entry.sizeBytes || 0;
    if (kept > MAX_ROWS || keptBytes > MAX_BYTES) {
      memory.delete(key);
      dropped.push(key);
    }
  }
  if (dropped.length) {
    getPrisma()
      .then((prisma) => prisma.kv.deleteMany({ where: { scope: SCOPE, key: { in: dropped } } }))
      .catch(() => warnUnavailable());
  }
}

// Callers are synchronous. Keep the encrypted payload in memory immediately
// and persist to Prisma KV in the background. Fail-open on storage errors.
export function writeThinking(changes) {
  if (!changes.length) return false;
  try {
    const now = Date.now();
    const expiresAt = now + TTL_MS;
    const pending = [];
    for (const { kind, id, value } of changes) {
      const key = cacheKey(kind, id);
      if (value === null) {
        memory.delete(key);
        pending.push(persist(key, null));
        continue;
      }
      const iv = randomBytes(IV_BYTES);
      const cipher = createCipheriv(ALGORITHM, keyMaterial(), iv);
      cipher.setAAD(Buffer.from(`${key}:${expiresAt}`));
      const payload = Buffer.concat([iv, cipher.update(JSON.stringify(value)), cipher.final(), cipher.getAuthTag()]).toString("base64");
      if (payload.length > MAX_ITEM_BYTES) throw new Error("Oversized thinking entry");
      const entry = { kind, expiresAt, sizeBytes: payload.length, payload };
      memory.set(key, entry);
      pending.push(persist(key, entry));
    }
    prune(now);
    Promise.all(pending).catch(() => warnUnavailable());
    return true;
  } catch {
    warnUnavailable();
    return false;
  }
}

setInterval(() => {
  try {
    prune(Date.now());
  } catch {
    warnUnavailable();
  }
}, CLEANUP_MS).unref?.();
