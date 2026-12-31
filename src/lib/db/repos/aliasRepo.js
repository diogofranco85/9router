import { getPrisma } from "../client.js";
import { makeKv, upsertKv } from "../helpers/kvStore.js";
import { getWorkspaceScope } from "../../auth/workspaceTenant.js";

const aliasKv = makeKv("modelAliases");
const customKv = makeKv("customModels");
const mitmKv = makeKv("mitmAlias");

async function scopedAliasKey(key) {
  const scope = await getWorkspaceScope();
  return scope?.tenantId ? `${scope.tenantId}:${key}` : key;
}

async function scopedAliasMap(all) {
  const scope = await getWorkspaceScope();
  if (!scope?.tenantId) return all;
  const prefix = `${scope.tenantId}:`;
  const out = {};
  for (const [key, value] of Object.entries(all || {})) {
    if (key.startsWith(prefix)) out[key.slice(prefix.length)] = value;
  }
  return out;
}

export async function getModelAliases() {
  return scopedAliasMap(await aliasKv.getAll());
}

export async function setModelAlias(alias, model) {
  await aliasKv.set(await scopedAliasKey(alias), model);
}

export async function deleteModelAlias(alias) {
  await aliasKv.remove(await scopedAliasKey(alias));
}

function customKey(providerAlias, id, type) {
  return `${providerAlias}|${id}|${type}`;
}

export async function getCustomModels() {
  const all = await scopedAliasMap(await customKv.getAll());
  return Object.values(all);
}

export async function addCustomModel({ providerAlias, id, type = "llm", name }) {
  const k = await scopedAliasKey(customKey(providerAlias, id, type));
  const prisma = await getPrisma();
  return prisma.$transaction(async (tx) => {
    const row = await tx.kv.findFirst({ where: { scope: "customModels", key: k } });
    if (row) return false;
    await upsertKv(tx, "customModels", k, { providerAlias, id, type, name: name || id });
    return true;
  });
}

export async function deleteCustomModel({ providerAlias, id, type = "llm" }) {
  await customKv.remove(await scopedAliasKey(customKey(providerAlias, id, type)));
}

export async function getMitmAlias(toolName) {
  if (toolName) {
    const v = await mitmKv.get(toolName);
    return v || {};
  }
  return await mitmKv.getAll();
}

export async function setMitmAliasAll(toolName, mappings) {
  await mitmKv.set(toolName, mappings || {});
}
