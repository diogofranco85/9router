import { getPrisma } from "../client.js";
import { asJson } from "../helpers/dates.js";
import { upsertKv } from "../helpers/kvStore.js";
import { getWorkspaceScope } from "../../auth/workspaceTenant.js";

const SCOPE = "disabledModels";

async function scopedKey(providerAlias) {
  const scope = await getWorkspaceScope();
  return scope?.tenantId ? `${scope.tenantId}:${providerAlias}` : providerAlias;
}

export async function getDisabledModels() {
  const prisma = await getPrisma();
  const scope = await getWorkspaceScope();
  const rows = await prisma.kv.findMany({ where: { scope: SCOPE } });
  const out = {};
  const prefix = scope?.tenantId ? `${scope.tenantId}:` : "";
  for (const r of rows) {
    if (prefix) {
      if (!String(r.key).startsWith(prefix)) continue;
      out[r.key.slice(prefix.length)] = asJson(r.value, []);
    } else {
      out[r.key] = asJson(r.value, []);
    }
  }
  return out;
}

export async function getDisabledByProvider(providerAlias) {
  const prisma = await getPrisma();
  const row = await prisma.kv.findFirst({ where: { scope: SCOPE, key: await scopedKey(providerAlias) } });
  return row ? (asJson(row.value, []) || []) : [];
}

export async function disableModels(providerAlias, ids) {
  if (!providerAlias || !Array.isArray(ids)) return;
  const prisma = await getPrisma();
  const key = await scopedKey(providerAlias);
  await prisma.$transaction(async (tx) => {
    const row = await tx.kv.findFirst({ where: { scope: SCOPE, key } });
    const current = row ? (asJson(row.value, []) || []) : [];
    const merged = [...new Set([...current, ...ids])];
    await upsertKv(tx, SCOPE, key, merged);
  });
}

export async function enableModels(providerAlias, ids) {
  if (!providerAlias) return;
  const prisma = await getPrisma();
  const key = await scopedKey(providerAlias);
  await prisma.$transaction(async (tx) => {
    if (!Array.isArray(ids) || ids.length === 0) {
      await tx.kv.deleteMany({ where: { scope: SCOPE, key } });
      return;
    }
    const row = await tx.kv.findFirst({ where: { scope: SCOPE, key } });
    const current = row ? (asJson(row.value, []) || []) : [];
    const removeSet = new Set(ids);
    const next = current.filter((id) => !removeSet.has(id));
    if (next.length === 0) {
      await tx.kv.deleteMany({ where: { scope: SCOPE, key } });
    } else {
      await upsertKv(tx, SCOPE, key, next);
    }
  });
}
