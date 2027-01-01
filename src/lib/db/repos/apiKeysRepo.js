import { v4 as uuidv4 } from "uuid";
import { getPrisma } from "../client.js";
import { toDate, toIso } from "../helpers/dates.js";
import { limitFromColumns, limitToColumns } from "../helpers/limits.js";
import { keyAccessFromColumns, keyAccessToColumns } from "@/shared/utils/keyAccess.js";
import { KEY_ACCESS_UNRESTRICTED } from "@/shared/constants/keyAccess.js";
import { isKeyExpired, limitPeriodBounds } from "@/shared/utils/keyLimits.js";
import {
  decryptApiKey,
  encryptApiKey,
  hashApiKey,
  maskApiKey,
} from "@/lib/auth/apiKeyCrypto.js";

const HASH_RE = /^[0-9a-f]{64}$/;

function accessAllowToJson(access) {
  const cols = keyAccessToColumns(access || KEY_ACCESS_UNRESTRICTED);
  let parsed = [];
  if (cols.accessAllow) {
    try {
      parsed = JSON.parse(cols.accessAllow);
    } catch {
      parsed = [];
    }
  }
  return {
    accessRestricted: cols.accessRestricted === 1,
    accessAllow: parsed,
  };
}

export function storedApiKeyValue(plain) {
  const value = String(plain || "").trim();
  if (!value) return null;
  return HASH_RE.test(value) ? value : hashApiKey(value);
}

function rowToKey(row) {
  if (!row) return null;
  const allowRaw = row.accessAllow;
  const allowCol =
    typeof allowRaw === "string"
      ? allowRaw
      : allowRaw == null
        ? null
        : JSON.stringify(allowRaw);
  const hashed = HASH_RE.test(String(row.key || ""));
  return {
    id: row.id,
    key: row.key,
    keyHash: hashed ? row.key : hashApiKey(row.key),
    keyPrefix: row.keyPrefix || maskApiKey(hashed ? "" : row.key),
    masked: row.keyPrefix || maskApiKey(hashed ? "" : row.key),
    name: row.name,
    note: row.note || null,
    machineId: row.machineId,
    userId: row.userId || null,
    isActive: row.isActive === true,
    createdAt: toIso(row.createdAt),
    access: keyAccessFromColumns(row.accessRestricted ? 1 : 0, allowCol),
    limit: limitFromColumns(row),
    expiresAt: toIso(row.expiresAt),
  };
}

function revealStoredKey(row) {
  if (row?.keyEncrypted) {
    try {
      return decryptApiKey(row.keyEncrypted);
    } catch {
      return null;
    }
  }
  return HASH_RE.test(String(row?.key || "")) ? null : row?.key || null;
}

async function findApiKeyRow(plain) {
  if (!plain) return null;
  const prisma = await getPrisma();
  const hashed = storedApiKeyValue(plain);
  const byHash = hashed ? await prisma.apiKey.findUnique({ where: { key: hashed } }) : null;
  if (byHash) return byHash;
  if (hashed !== plain) {
    return prisma.apiKey.findUnique({ where: { key: plain } });
  }
  return null;
}

export async function getApiKeys({ userId } = {}) {
  const prisma = await getPrisma();
  const where = {};
  if (userId !== undefined) {
    where.userId = userId;
  } else {
    const { getWorkspaceScope } = await import("../../auth/workspaceTenant.js");
    const scope = await getWorkspaceScope();
    if (scope?.userId) where.userId = scope.userId;
  }
  const rows = await prisma.apiKey.findMany({
    where,
    orderBy: { createdAt: "asc" },
  });
  return rows.map((row) => rowToKey(row));
}

export async function getApiKeysByUserId(userId) {
  return getApiKeys({ userId });
}

export async function getApiKeyById(id) {
  const prisma = await getPrisma();
  return rowToKey(await prisma.apiKey.findUnique({ where: { id } }));
}

export async function getApiKeyByKey(key) {
  return rowToKey(await findApiKeyRow(key));
}

export async function revealApiKeyById(id) {
  const prisma = await getPrisma();
  const row = await prisma.apiKey.findUnique({ where: { id } });
  return revealStoredKey(row);
}

/**
 * Create an API key.
 * Third arg accepts `{ userId, limit, expiresAt, note, access }`.
 */
export async function createApiKey(name, machineId, options = {}) {
  if (!machineId) throw new Error("machineId is required");
  const prisma = await getPrisma();
  const { generateApiKeyWithMachine } = await import("@/shared/utils/apiKey");
  const result = generateApiKeyWithMachine(machineId);
  const access = options.access || KEY_ACCESS_UNRESTRICTED;
  const accessCols = accessAllowToJson(access);
  const limitCols = limitToColumns(options.limit || null);
  const createdAt = new Date();
  const hashed = hashApiKey(result.key);
  const apiKey = {
    id: uuidv4(),
    name,
    note: options.note || null,
    key: result.key,
    keyHash: hashed,
    keyPrefix: maskApiKey(result.key),
    machineId,
    userId: options.userId || null,
    isActive: true,
    createdAt: createdAt.toISOString(),
    access: {
      restricted: !!accessCols.accessRestricted,
      allow: accessCols.accessAllow || [],
    },
    limit: options.limit || null,
    expiresAt: options.expiresAt || null,
  };

  await prisma.apiKey.create({
    data: {
      id: apiKey.id,
      key: hashed,
      keyEncrypted: encryptApiKey(result.key),
      keyPrefix: apiKey.keyPrefix,
      name: apiKey.name,
      note: apiKey.note,
      machineId: apiKey.machineId,
      userId: apiKey.userId,
      isActive: true,
      accessRestricted: accessCols.accessRestricted,
      accessAllow: accessCols.accessAllow,
      ...limitCols,
      expiresAt: apiKey.expiresAt ? toDate(apiKey.expiresAt) : null,
      createdAt,
    },
  });
  return apiKey;
}

export async function updateApiKey(id, data) {
  const prisma = await getPrisma();
  return prisma.$transaction(async (tx) => {
    const row = await tx.apiKey.findUnique({ where: { id } });
    if (!row) return null;
    const merged = { ...rowToKey(row), ...data };
    const accessCols = accessAllowToJson(merged.access);
    const limitCols = limitToColumns(merged.limit || null);
    await tx.apiKey.update({
      where: { id },
      data: {
        name: merged.name,
        note: merged.note || null,
        machineId: merged.machineId,
        userId: merged.userId || null,
        isActive: !!merged.isActive,
        accessRestricted: accessCols.accessRestricted,
        accessAllow: accessCols.accessAllow,
        ...limitCols,
        expiresAt: merged.expiresAt ? toDate(merged.expiresAt) : null,
      },
    });
    return rowToKey(await tx.apiKey.findUnique({ where: { id } }));
  });
}

export async function deleteApiKey(id) {
  const prisma = await getPrisma();
  try {
    await prisma.apiKey.delete({ where: { id } });
    return true;
  } catch {
    return false;
  }
}

/**
 * Validate an API key for /v1 access.
 * When the key belongs to a user, that user must be active and have permApi.
 * Also rejects expired keys (and expired owning users).
 */
export async function validateApiKey(key) {
  const prisma = await getPrisma();
  const row = await findApiKeyRow(key);
  if (!row || row.isActive !== true) return false;
  if (isKeyExpired({ expiresAt: row.expiresAt })) return false;

  if (!row.userId) return true;

  const user = await prisma.user.findUnique({ where: { id: row.userId } });
  if (!user) return false;
  if (user.isBlocked === true) return false;
  if (user.permApi === false) return false;
  if (isKeyExpired({ expiresAt: user.expiresAt })) return false;
  return true;
}

/** Spend of `key` in its limit's current reset period: { cost, tokens }. */
export async function getApiKeyPeriodUsage(key, reset, now = new Date()) {
  const prisma = await getPrisma();
  const stored = storedApiKeyValue(key);
  const { start } = limitPeriodBounds(reset, now);
  const { _sum } = await prisma.usageHistory.aggregate({
    where: {
      apiKey: { in: [stored, key].filter(Boolean) },
      ...(start ? { timestamp: { gte: start } } : {}),
    },
    _sum: { cost: true, promptTokens: true, completionTokens: true },
  });
  return {
    cost: _sum.cost || 0,
    tokens: (_sum.promptTokens || 0) + (_sum.completionTokens || 0),
  };
}

/** Aggregate spend for all keys owned by `userId` in the period. */
export async function getUserPeriodUsage(userId, reset, now = new Date()) {
  if (!userId) return { cost: 0, tokens: 0 };
  const prisma = await getPrisma();
  const keys = await prisma.apiKey.findMany({
    where: { userId },
    select: { key: true },
  });
  const keyValues = [...new Set(keys.flatMap((k) => [k.key, storedApiKeyValue(k.key)].filter(Boolean)))];
  if (keyValues.length === 0) return { cost: 0, tokens: 0 };

  const { start } = limitPeriodBounds(reset, now);
  const { _sum } = await prisma.usageHistory.aggregate({
    where: {
      apiKey: { in: keyValues },
      ...(start ? { timestamp: { gte: start } } : {}),
    },
    _sum: { cost: true, promptTokens: true, completionTokens: true },
  });
  return {
    cost: _sum.cost || 0,
    tokens: (_sum.promptTokens || 0) + (_sum.completionTokens || 0),
  };
}
