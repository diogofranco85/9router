// Public API barrel — all DB functions
import { getPrisma } from "./client.js";
import { asJson, asObject, toDate, toIso } from "./helpers/dates.js";
import { upsertKv } from "./helpers/kvStore.js";

// Settings
export {
  getSettings, updateSettings, isCloudEnabled, getCloudUrl, exportSettings,
} from "./repos/settingsRepo.js";

// Provider connections
export {
  getProviderConnections, getProviderConnectionById,
  createProviderConnection, updateProviderConnection,
  deleteProviderConnection, deleteProviderConnectionsByProvider,
  reorderProviderConnections, cleanupProviderConnections,
} from "./repos/connectionsRepo.js";

// Provider nodes
export {
  getProviderNodes, getProviderNodeById,
  createProviderNode, updateProviderNode, deleteProviderNode,
} from "./repos/nodesRepo.js";

// Proxy pools
export {
  getProxyPools, getProxyPoolById,
  createProxyPool, updateProxyPool, deleteProxyPool,
} from "./repos/proxyPoolsRepo.js";

// Users (access control)
export {
  countUsers, countDashboardUsers, getUsers, getUserById, getUserByEmail, getUserByBifrostUserId,
  createUser, updateUser, setUserPassword, resetUserPassword, deleteUser,
  generateRandomPassword, hashPassword, verifyUserPassword,
  setUserTotpSecret, enableUserTotp, disableUserTotp,
} from "./repos/usersRepo.js";

// Passkeys (WebAuthn)
export {
  listPasskeysByUserId, getPasskeyByCredentialId, createPasskey,
  updatePasskeyCounter, renamePasskey, deletePasskey, deletePasskeysByUserId,
  countPasskeysByUserId, toPublicPasskey,
} from "./repos/passkeysRepo.js";

// Projects (corporate)
export {
  getProjects, getProjectById, getProjectMap,
  createProject, updateProject, deleteProject, countUsersByProject,
} from "./repos/projectsRepo.js";

// API keys
export {
  getApiKeys, getApiKeysByUserId, getApiKeyById, getApiKeyByKey,
  createApiKey, updateApiKey, deleteApiKey, validateApiKey,
  getApiKeyPeriodUsage, getUserPeriodUsage, revealApiKeyById, storedApiKeyValue,
} from "./repos/apiKeysRepo.js";

// Combos
export {
  getCombos, getComboById, getComboByName,
  createCombo, updateCombo, deleteCombo,
} from "./repos/combosRepo.js";

// Chat sessions
export {
  getChatSessions, getChatSessionById,
  createChatSession, updateChatSession, upsertChatSession,
  deleteChatSession, importChatSessions,
  buildShareContext, clipTitle,
} from "./repos/chatRepo.js";

// Chat shares
export {
  getChatSharesForUser, getChatShareById, markChatShareRead, shareChatMessage,
} from "./repos/chatShareRepo.js";

export {
  createChatShareLink, getPublicChatShare, deleteChatShareLinksForSession,
} from "./repos/chatShareLinkRepo.js";

export {
  getChatUserPreference, saveChatUserPreference,
} from "./repos/chatUserPreferenceRepo.js";

// Aliases (model + custom + mitm)
export {
  getModelAliases, setModelAlias, deleteModelAlias,
  getCustomModels, addCustomModel, deleteCustomModel,
  getMitmAlias, setMitmAliasAll,
} from "./repos/aliasRepo.js";

// Pricing
export {
  getPricing, getPricingForModel, updatePricing, resetPricing, resetAllPricing,
} from "./repos/pricingRepo.js";

// Disabled models
export {
  getDisabledModels, getDisabledByProvider, disableModels, enableModels,
} from "./repos/disabledModelsRepo.js";

// Usage
export {
  statsEmitter, trackPendingRequest, getActiveProviders, getActiveRequests,
  saveRequestUsage, getUsageHistory, getUsageStats, getKeyUsage, getChartData,
  appendRequestLog, getRecentLogs,
} from "./repos/usageRepo.js";

// Request details
export {
  saveRequestDetail, getRequestDetails, getRequestDetailById, getDistinctProviders,
} from "./repos/requestDetailsRepo.js";

function splitConn(c) {
  const { id, provider, authType, name, email, priority, isActive, tenantId, userId, createdAt, updatedAt, ...rest } = c;
  return {
    id,
    provider,
    authType: authType || "oauth",
    name: name || null,
    email: email || null,
    priority: priority ?? null,
    isActive: isActive !== false,
    tenantId: tenantId || null,
    userId: userId || null,
    data: rest,
    createdAt: toDate(createdAt || new Date().toISOString()),
    updatedAt: toDate(updatedAt || new Date().toISOString()),
  };
}

function splitNode(n) {
  const { id, type, name, tenantId, userId, createdAt, updatedAt, ...rest } = n;
  return {
    id,
    type: type || null,
    name: name || null,
    tenantId: tenantId || null,
    userId: userId || null,
    data: rest,
    createdAt: toDate(createdAt || new Date().toISOString()),
    updatedAt: toDate(updatedAt || new Date().toISOString()),
  };
}

function splitPool(p) {
  const { id, isActive, testStatus, tenantId, userId, createdAt, updatedAt, ...rest } = p;
  return {
    id,
    isActive: isActive !== false,
    testStatus: testStatus || "unknown",
    tenantId: tenantId || null,
    userId: userId || null,
    data: rest,
    createdAt: toDate(createdAt || new Date().toISOString()),
    updatedAt: toDate(updatedAt || new Date().toISOString()),
  };
}

export async function exportDb() {
  const prisma = await getPrisma();
  const { exportSettings } = await import("./repos/settingsRepo.js");

  const [
    connections,
    nodes,
    pools,
    apiKeys,
    users,
    combos,
    chatSessions,
    aliases,
    customs,
    mitm,
    pricing,
  ] = await Promise.all([
    prisma.providerConnection.findMany(),
    prisma.providerNode.findMany(),
    prisma.proxyPool.findMany(),
    prisma.apiKey.findMany(),
    prisma.user.findMany(),
    prisma.combo.findMany(),
    prisma.chatSession.findMany({ orderBy: { updatedAt: "desc" } }),
    prisma.kv.findMany({ where: { scope: "modelAliases" } }),
    prisma.kv.findMany({ where: { scope: "customModels" } }),
    prisma.kv.findMany({ where: { scope: "mitmAlias" } }),
    prisma.kv.findMany({ where: { scope: "pricing" } }),
  ]);

  const out = {
    settings: await exportSettings(),
    providerConnections: connections.map((r) => ({
      ...asObject(r.data),
      id: r.id,
      provider: r.provider,
      authType: r.authType,
      name: r.name,
      email: r.email,
      priority: r.priority,
      isActive: r.isActive === true,
      createdAt: toIso(r.createdAt),
      updatedAt: toIso(r.updatedAt),
    })),
    providerNodes: nodes.map((r) => ({
      ...asObject(r.data),
      id: r.id,
      type: r.type,
      name: r.name,
      createdAt: toIso(r.createdAt),
      updatedAt: toIso(r.updatedAt),
    })),
    proxyPools: pools.map((r) => ({
      ...asObject(r.data),
      id: r.id,
      isActive: r.isActive === true,
      testStatus: r.testStatus,
      createdAt: toIso(r.createdAt),
      updatedAt: toIso(r.updatedAt),
    })),
    apiKeys: apiKeys.map((r) => ({
      id: r.id,
      key: r.key,
      name: r.name,
      machineId: r.machineId,
      userId: r.userId || null,
      isActive: r.isActive === true,
      createdAt: toIso(r.createdAt),
    })),
    users: users.map((r) => ({
      id: r.id,
      email: r.email,
      name: r.name || null,
      passwordHash: r.passwordHash,
      mustChangePassword: r.mustChangePassword === true,
      isBlocked: r.isBlocked === true,
      permDashboard: r.permDashboard !== false,
      permChat: r.permChat !== false,
      permApi: r.permApi !== false,
      projectId: r.projectId || null,
      createdAt: toIso(r.createdAt),
      updatedAt: toIso(r.updatedAt),
    })),
    combos: combos.map((r) => ({
      id: r.id,
      name: r.name,
      kind: r.kind,
      models: asJson(r.models, []),
      createdAt: toIso(r.createdAt),
      updatedAt: toIso(r.updatedAt),
    })),
    chatSessions: chatSessions.map((r) => ({
      id: r.id,
      title: r.title || "New chat",
      mode: r.mode || null,
      requestModel: r.requestModel || "",
      modelLabel: r.modelLabel || "",
      messages: asJson(r.messages, []),
      createdAt: toIso(r.createdAt),
      updatedAt: toIso(r.updatedAt),
    })),
    modelAliases: {},
    customModels: [],
    mitmAlias: {},
    pricing: {},
  };

  for (const r of aliases) out.modelAliases[r.key] = asJson(r.value);
  for (const r of customs) out.customModels.push(asJson(r.value));
  for (const r of mitm) out.mitmAlias[r.key] = asJson(r.value);
  for (const r of pricing) out.pricing[r.key] = asJson(r.value);

  return out;
}

export async function importDb(payload) {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    throw new Error("Invalid database payload");
  }
  const prisma = await getPrisma();
  const { exportSettings, retainLegacyOidcIssuer, rotateRestoredPasswordSessions, withoutPasswordInputs } = await import("./repos/settingsRepo.js");
  const previousSettings = await exportSettings();
  const restoredSettings = payload.settings ? withoutPasswordInputs(payload.settings) : {};
  await rotateRestoredPasswordSessions(previousSettings, restoredSettings);
  await retainLegacyOidcIssuer(restoredSettings.oidcIssuerUrl);

  await prisma.$transaction(async (tx) => {
    await tx.settings.deleteMany();
    await tx.providerConnection.deleteMany();
    await tx.providerNode.deleteMany();
    await tx.proxyPool.deleteMany();
    await tx.apiKey.deleteMany();
    await tx.user.deleteMany();
    await tx.combo.deleteMany();
    await tx.chatSession.deleteMany();
    await tx.kv.deleteMany({
      where: { scope: { in: ["modelAliases", "customModels", "mitmAlias", "pricing", "providerModels"] } },
    });

    if (payload.settings) {
      await tx.settings.create({
        data: { id: 1, data: restoredSettings },
      });
    } else {
      await tx.settings.create({ data: { id: 1, data: {} } });
    }

    for (const c of payload.providerConnections || []) {
      await tx.providerConnection.create({ data: splitConn(c) });
    }
    for (const n of payload.providerNodes || []) {
      await tx.providerNode.create({ data: splitNode(n) });
    }
    for (const p of payload.proxyPools || []) {
      await tx.proxyPool.create({ data: splitPool(p) });
    }
    for (const k of payload.apiKeys || []) {
      await tx.apiKey.create({
        data: {
          id: k.id,
          key: k.key,
          name: k.name || null,
          machineId: k.machineId || null,
          userId: k.userId || null,
          isActive: k.isActive !== false,
          createdAt: toDate(k.createdAt || new Date().toISOString()),
        },
      });
    }
    for (const u of payload.users || []) {
      await tx.user.create({
        data: {
          id: u.id,
          email: u.email,
          name: u.name || null,
          passwordHash: u.passwordHash,
          mustChangePassword: u.mustChangePassword !== false,
          isBlocked: u.isBlocked === true,
          permDashboard: u.permDashboard !== false,
          permChat: u.permChat !== false,
          permApi: u.permApi !== false,
          projectId: u.projectId || null,
          createdAt: toDate(u.createdAt || new Date().toISOString()),
          updatedAt: toDate(u.updatedAt || new Date().toISOString()),
        },
      });
    }
    for (const c of payload.combos || []) {
      await tx.combo.create({
        data: {
          id: c.id,
          name: c.name,
          kind: c.kind || null,
          tenantId: c.tenantId || null,
          userId: c.userId || null,
          models: c.models || [],
          createdAt: toDate(c.createdAt || new Date().toISOString()),
          updatedAt: toDate(c.updatedAt || new Date().toISOString()),
        },
      });
    }
    for (const s of payload.chatSessions || []) {
      await tx.chatSession.create({
        data: {
          id: s.id,
          title: s.title || "New chat",
          mode: s.mode || null,
          requestModel: s.requestModel || null,
          modelLabel: s.modelLabel || null,
          messages: Array.isArray(s.messages) ? s.messages : [],
          createdAt: toDate(s.createdAt || new Date().toISOString()),
          updatedAt: toDate(s.updatedAt || new Date().toISOString()),
        },
      });
    }
    for (const [a, m] of Object.entries(payload.modelAliases || {})) {
      await upsertKv(tx, "modelAliases", a, m);
    }
    for (const m of payload.customModels || []) {
      const k = `${m.providerAlias}|${m.id}|${m.type || "llm"}`;
      await upsertKv(tx, "customModels", k, m);
    }
    for (const [tool, mappings] of Object.entries(payload.mitmAlias || {})) {
      await upsertKv(tx, "mitmAlias", tool, mappings || {});
    }
    for (const [provider, models] of Object.entries(payload.pricing || {})) {
      await upsertKv(tx, "pricing", provider, models || {});
    }
  });

  return await exportDb();
}

export async function initDb() {
  await getPrisma();
  const { preserveLegacyOidcIssuer } = await import("./repos/settingsRepo.js");
  await preserveLegacyOidcIssuer();
}
