import { v4 as uuidv4 } from "uuid";
import { getPrisma } from "../client.js";
import { asJson, asObject, toDate, toIso } from "../helpers/dates.js";
import { upsertKv } from "../helpers/kvStore.js";
import { getWorkspaceScope, resourceBelongsToWorkspace } from "../../auth/workspaceTenant.js";

const CATALOG_SCOPE = "providerModels";

export async function readProviderCatalogs(providers) {
  const catalogs = new Map();
  if (!providers.size) return catalogs;
  const prisma = await getPrisma();
  const rows = providers.size === 1
    ? await prisma.kv.findMany({ where: { scope: CATALOG_SCOPE, key: providers.values().next().value } })
    : await prisma.kv.findMany({ where: { scope: CATALOG_SCOPE } });
  for (const { key, value } of rows) {
    if (!providers.has(key)) continue;
    const entry = asJson(value);
    if (entry?.provider === key && Array.isArray(entry.models) && entry.models.length) {
      catalogs.set(key, entry);
    }
  }
  return catalogs;
}

export async function listCatalogProviders() {
  const prisma = await getPrisma();
  const scopeWhere = await scopedConnectionWhere({ isActive: true });
  const [connections, catalogs] = await Promise.all([
    prisma.providerConnection.findMany({ where: scopeWhere, select: { provider: true } }),
    prisma.kv.findMany({ where: { scope: CATALOG_SCOPE }, select: { key: true } }),
  ]);
  const saved = new Set(catalogs.map((row) => row.key));
  return [...new Set(connections.map((row) => row.provider))].map((provider) => ({
    provider,
    savedId: saved.has(provider) ? provider : null,
  }));
}

export async function saveProviderCatalog(conn, catalog) {
  const prisma = await getPrisma();
  return prisma.$transaction(async (tx) => {
    const row = await tx.providerConnection.findUnique({ where: { id: conn.id } });
    const current = rowToConn(row);
    if (!current?.isActive || catalogSourceChanged(conn, current)) return false;
    await upsertKv(tx, CATALOG_SCOPE, conn.provider, JSON.parse(JSON.stringify(catalog)));
    return true;
  });
}

function catalogSourceChanged(before, after) {
  return before.provider !== after.provider || before.apiKey !== after.apiKey ||
    before.email !== after.email || before.authType !== after.authType || before.projectId !== after.projectId ||
    (before.authType === "access_token" && before.accessToken !== after.accessToken) ||
    ["baseUrl", "region", "kimchiEndpoint", "chatgptAccountId", "projectId", "antigravityAccountBinding"].some((key) =>
      before.providerSpecificData?.[key] !== after.providerSpecificData?.[key]);
}

async function clearUnusedCatalog(tx, provider, excludeId) {
  const remaining = await tx.providerConnection.count({
    where: excludeId ? { provider, id: { not: excludeId } } : { provider },
  });
  if (remaining) return;
  const deleted = await tx.kv.deleteMany({ where: { scope: CATALOG_SCOPE, key: provider } });
  if (deleted.count) globalThis.__routerModelSync?.forget(provider);
}

function scheduleCatalog(conn) {
  if (conn?.isActive) globalThis.__routerModelSync?.enqueue(conn);
}

const OPTIONAL_FIELDS = [
  "displayName", "email", "globalPriority", "defaultModel",
  "accessToken", "refreshToken", "expiresAt", "tokenType",
  "scope", "projectId", "apiKey", "testStatus",
  "lastTested", "lastError", "lastErrorAt", "rateLimitedUntil", "expiresIn", "errorCode",
  "consecutiveUseCount", "idToken", "lastRefreshAt",
];

const MODEL_LOCK_PREFIX = "modelLock_";

function resetHealthStateOnActivation(existing, patch) {
  if (patch?.testStatus !== "active") return patch;

  const normalized = {
    ...patch,
    testStatus: "active",
    lastError: Object.hasOwn(patch, "lastError") ? patch.lastError : null,
    lastErrorAt: Object.hasOwn(patch, "lastErrorAt") ? patch.lastErrorAt : null,
    errorCode: null,
    rateLimitedUntil: null,
    backoffLevel: 0,
  };

  for (const key of Object.keys(existing || {})) {
    if (key.startsWith(MODEL_LOCK_PREFIX)) normalized[key] = null;
  }

  // Both OAuth reconnection and a duplicate sign-in activate the row inside this transaction.
  if (existing.provider === "antigravity" && patch.authType === "oauth" && patch.providerSpecificData?.antigravityAccountBinding) {
    const binding = existing.providerSpecificData?.antigravityAccountBinding;
    const sameAccount = binding
      ? binding === patch.providerSpecificData.antigravityAccountBinding
      : existing.email && existing.email.trim().toLowerCase() === patch.email?.trim().toLowerCase();
    if (!sameAccount) throw new Error("Sign in with the original Google account or add a separate Antigravity connection.");
    normalized.providerSpecificData = { ...existing.providerSpecificData, ...patch.providerSpecificData };
  }
  return normalized;
}

function rowToConn(row) {
  if (!row) return null;
  const extra = asObject(row.data);
  return {
    ...extra,
    id: row.id,
    provider: row.provider,
    authType: row.authType,
    name: row.name,
    email: row.email,
    priority: row.priority,
    isActive: row.isActive === true,
    tenantId: row.tenantId || extra.tenantId || null,
    userId: row.userId || extra.userId || null,
    createdAt: toIso(row.createdAt),
    updatedAt: toIso(row.updatedAt),
  };
}

function connToData(c) {
  const { id, provider, authType, name, email, priority, isActive, tenantId, userId, createdAt, updatedAt, ...rest } = c;
  return {
    id,
    provider,
    authType,
    name: name ?? null,
    email: email ?? null,
    priority: priority ?? null,
    isActive: isActive !== false,
    tenantId: tenantId || null,
    userId: userId || null,
    data: rest,
    createdAt: toDate(createdAt),
    updatedAt: toDate(updatedAt),
  };
}

async function scopedConnectionWhere(extra = {}) {
  const scope = await getWorkspaceScope();
  return scope?.tenantId ? { ...extra, tenantId: scope.tenantId } : extra;
}

async function assertConnectionAccess(conn) {
  if (!conn) return null;
  const scope = await getWorkspaceScope();
  return resourceBelongsToWorkspace(conn, scope) ? conn : null;
}

async function upsertConn(tx, c) {
  const r = connToData(c);
  await tx.providerConnection.upsert({
    where: { id: r.id },
    create: r,
    update: {
      provider: r.provider,
      authType: r.authType,
      name: r.name,
      email: r.email,
      priority: r.priority,
      isActive: r.isActive,
      tenantId: r.tenantId,
      userId: r.userId,
      data: r.data,
      updatedAt: r.updatedAt,
    },
  });
}

function deriveConnectionName(data, fallbackName) {
  if (data.provider === "github") {
    return data.providerSpecificData?.githubLogin
      || data.providerSpecificData?.githubEmail
      || data.email
      || data.providerSpecificData?.githubName
      || fallbackName;
  }
  return fallbackName;
}

async function reorderInTx(tx, providerId, tenantId = undefined) {
  const where = { provider: providerId };
  if (tenantId !== undefined) where.tenantId = tenantId;
  const list = (await tx.providerConnection.findMany({ where }))
    .map(rowToConn);
  list.sort((a, b) => {
    const pDiff = (a.priority || 0) - (b.priority || 0);
    if (pDiff !== 0) return pDiff;
    return new Date(b.updatedAt || 0) - new Date(a.updatedAt || 0);
  });
  for (let i = 0; i < list.length; i++) {
    await tx.providerConnection.update({
      where: { id: list[i].id },
      data: { priority: i + 1 },
    });
  }
}

export async function getProviderConnections(filter = {}) {
  const prisma = await getPrisma();
  const where = await scopedConnectionWhere();
  if (filter.provider) where.provider = filter.provider;
  if (filter.isActive !== undefined) where.isActive = !!filter.isActive;
  if (filter.tenantId) where.tenantId = filter.tenantId;
  const rows = await prisma.providerConnection.findMany({ where });
  const list = rows.map(rowToConn);
  list.sort((a, b) => (a.priority || 999) - (b.priority || 999));
  return list;
}

export async function getProviderConnectionById(id) {
  const prisma = await getPrisma();
  const row = await prisma.providerConnection.findUnique({ where: { id } });
  return assertConnectionAccess(rowToConn(row));
}

export async function createProviderConnection(data) {
  const prisma = await getPrisma();
  const now = new Date().toISOString();

  const scope = await getWorkspaceScope();
  const result = await prisma.$transaction(async (tx) => {
    const where = { provider: data.provider };
    if (scope?.tenantId) where.tenantId = scope.tenantId;
    const all = (await tx.providerConnection.findMany({ where }))
      .map(rowToConn);

    let existing = null;
    if (data.authType === "oauth" && data.email) {
      const incomingUsername = data.providerSpecificData?.username;
      const incomingWs = data.providerSpecificData?.chatgptAccountId;
      existing = all.find((c) => {
        if (c.authType !== "oauth" || c.email !== data.email) return false;
        if (data.provider === "codex") {
          const existingWs = c.providerSpecificData?.chatgptAccountId;
          return !!incomingWs && !!existingWs && incomingWs === existingWs;
        }
        const existingWs = c.providerSpecificData?.chatgptAccountId;
        if (incomingWs && existingWs) return incomingWs === existingWs;
        if (incomingWs && !existingWs) return false;
        if (!incomingWs && existingWs) return false;
        const existingUsername = c.providerSpecificData?.username;
        if (incomingUsername && existingUsername) {
          return incomingUsername === existingUsername;
        }
        if (incomingUsername || existingUsername) return false;
        return true;
      });
    } else if (data.authType === "apikey" && data.name) {
      existing = all.find((c) => c.authType === "apikey" && c.name === data.name);
    }

    if (existing) {
      // Name collision on an apikey connection used to silently replace the
      // stored apiKey, so a script that reused names ("Key 1", "Key 2", …)
      // destroyed existing pool entries with no 409 and no warning. Callers that
      // genuinely mean "update this one" pass allowOverwrite; everyone else gets
      // a typed error naming the row that would have been replaced. #4311
      if (data.allowOverwrite === false) {
        const err = new Error(
          `A connection named "${existing.name}" already exists for provider "${data.provider}". ` +
          `Pass allowOverwrite: true to replace it.`
        );
        err.code = "PROVIDER_NAME_CONFLICT";
        err.existingId = existing.id;
        err.existingName = existing.name;
        throw err;
      }
      const normalized = resetHealthStateOnActivation(existing, data);
      const merged = { ...existing, ...normalized, updatedAt: now };
      if (catalogSourceChanged(existing, merged)) await clearUnusedCatalog(tx, existing.provider, existing.id);
      await upsertConn(tx, merged);
      return merged;
    }

    let connectionName = data.name || null;
    if (!connectionName && (data.authType === "oauth" || data.authType === "access_token")) {
      connectionName = deriveConnectionName(data, data.email || `Account ${all.length + 1}`);
    }
    let connectionPriority = data.priority;
    if (!connectionPriority) {
      connectionPriority = all.reduce((m, c) => Math.max(m, c.priority || 0), 0) + 1;
    }

    const conn = {
      id: uuidv4(),
      provider: data.provider,
      authType: data.authType || "oauth",
      name: connectionName,
      priority: connectionPriority,
      isActive: data.isActive !== undefined ? data.isActive : true,
      tenantId: data.tenantId || scope?.tenantId || null,
      userId: data.userId || scope?.userId || null,
      createdAt: now,
      updatedAt: now,
    };
    for (const f of OPTIONAL_FIELDS) {
      if (data[f] !== undefined && data[f] !== null) conn[f] = data[f];
    }
    if (data.providerSpecificData && Object.keys(data.providerSpecificData).length > 0) {
      conn.providerSpecificData = data.providerSpecificData;
    }
    if (data.email !== undefined) conn.email = data.email;

    await upsertConn(tx, conn);
    await reorderInTx(tx, data.provider, conn.tenantId);
    return conn;
  });
  scheduleCatalog(result);
  return result;
}

export async function updateProviderConnection(id, data) {
  const prisma = await getPrisma();
  let resync = false;
  const result = await prisma.$transaction(async (tx) => {
    const row = await tx.providerConnection.findUnique({ where: { id } });
    if (!row) return null;
    const existing = await assertConnectionAccess(rowToConn(row));
    if (!existing) return null;
    const normalized = resetHealthStateOnActivation(existing, data);
    const merged = { ...existing, ...normalized, updatedAt: new Date().toISOString() };
    await upsertConn(tx, merged);
    const changed = catalogSourceChanged(existing, merged);
    if (changed) await clearUnusedCatalog(tx, existing.provider, id);
    resync = changed || (!existing.isActive && merged.isActive);
    if (data.priority !== undefined) await reorderInTx(tx, existing.provider, existing.tenantId);
    return merged;
  });
  if (resync) scheduleCatalog(result);
  return result;
}

export async function deleteProviderConnection(id) {
  const prisma = await getPrisma();
  return prisma.$transaction(async (tx) => {
    const row = await tx.providerConnection.findUnique({ where: { id } });
    if (!row) return false;
    const existing = await assertConnectionAccess(rowToConn(row));
    if (!existing) return false;
    await tx.providerConnection.delete({ where: { id } });
    await clearUnusedCatalog(tx, row.provider, id);
    await reorderInTx(tx, row.provider, existing.tenantId);
    return true;
  });
}

export async function deleteProviderConnectionsByProvider(providerId) {
  const prisma = await getPrisma();
  const where = await scopedConnectionWhere({ provider: providerId });
  const result = await prisma.$transaction(async (tx) => {
    await tx.kv.deleteMany({ where: { scope: CATALOG_SCOPE, key: providerId } });
    return tx.providerConnection.deleteMany({ where });
  });
  globalThis.__routerModelSync?.forget(providerId);
  return result.count;
}

export async function reorderProviderConnections(providerId) {
  const prisma = await getPrisma();
  const scope = await getWorkspaceScope();
  await prisma.$transaction(async (tx) => {
    await reorderInTx(tx, providerId, scope?.tenantId);
  });
}

export async function cleanupProviderConnections() {
  const prisma = await getPrisma();
  const fieldsToCheck = [
    "displayName", "email", "globalPriority", "defaultModel",
    "accessToken", "refreshToken", "expiresAt", "tokenType",
    "scope", "projectId", "apiKey", "testStatus",
    "lastTested", "lastError", "lastErrorAt", "rateLimitedUntil", "expiresIn",
    "consecutiveUseCount",
  ];
  return prisma.$transaction(async (tx) => {
    const rows = await tx.providerConnection.findMany();
    let cleaned = 0;
    for (const row of rows) {
      const conn = rowToConn(row);
      let dirty = false;
      for (const f of fieldsToCheck) {
        if (conn[f] === null || conn[f] === undefined) {
          if (f in conn) { delete conn[f]; cleaned++; dirty = true; }
        }
      }
      if (conn.providerSpecificData && Object.keys(conn.providerSpecificData).length === 0) {
        delete conn.providerSpecificData;
        cleaned++;
        dirty = true;
      }
      if (dirty) await upsertConn(tx, conn);
    }
    return cleaned;
  });
}
