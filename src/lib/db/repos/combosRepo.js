import { v4 as uuidv4 } from "uuid";
import { getPrisma } from "../client.js";
import { asJson, toDate, toIso } from "../helpers/dates.js";
import { getWorkspaceScope, resourceBelongsToWorkspace } from "../../auth/workspaceTenant.js";

function rowToCombo(row) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    kind: row.kind,
    tenantId: row.tenantId || null,
    userId: row.userId || null,
    models: asJson(row.models, []),
    createdAt: toIso(row.createdAt),
    updatedAt: toIso(row.updatedAt),
  };
}

async function comboWhere(extra = {}) {
  const scope = await getWorkspaceScope();
  return scope?.tenantId ? { ...extra, tenantId: scope.tenantId } : extra;
}

async function assertComboAccess(combo) {
  if (!combo) return null;
  const scope = await getWorkspaceScope();
  return resourceBelongsToWorkspace(combo, scope) ? combo : null;
}

export async function getCombos() {
  const prisma = await getPrisma();
  const rows = await prisma.combo.findMany({
    where: await comboWhere(),
    orderBy: { createdAt: "asc" },
  });
  return rows.map(rowToCombo);
}

export async function getComboById(id) {
  const prisma = await getPrisma();
  return assertComboAccess(rowToCombo(await prisma.combo.findUnique({ where: { id } })));
}

export async function getComboByName(name) {
  const prisma = await getPrisma();
  const row = await prisma.combo.findFirst({ where: await comboWhere({ name }) });
  return rowToCombo(row);
}

export async function createCombo(data) {
  const prisma = await getPrisma();
  const scope = await getWorkspaceScope();
  const now = new Date().toISOString();
  const combo = {
    id: uuidv4(),
    name: data.name,
    kind: data.kind || null,
    tenantId: data.tenantId || scope?.tenantId || null,
    userId: data.userId || scope?.userId || null,
    models: data.models || [],
    createdAt: now,
    updatedAt: now,
  };
  await prisma.combo.create({
    data: {
      id: combo.id,
      name: combo.name,
      kind: combo.kind,
      tenantId: combo.tenantId,
      userId: combo.userId,
      models: combo.models,
      createdAt: toDate(combo.createdAt),
      updatedAt: toDate(combo.updatedAt),
    },
  });
  return combo;
}

export async function updateCombo(id, data) {
  const prisma = await getPrisma();
  return prisma.$transaction(async (tx) => {
    const row = await tx.combo.findUnique({ where: { id } });
    const existing = await assertComboAccess(rowToCombo(row));
    if (!existing) return null;
    const merged = { ...existing, ...data, updatedAt: new Date().toISOString() };
    await tx.combo.update({
      where: { id },
      data: {
        name: merged.name,
        kind: merged.kind,
        models: merged.models || [],
        updatedAt: toDate(merged.updatedAt),
      },
    });
    return merged;
  });
}

export async function deleteCombo(id) {
  const prisma = await getPrisma();
  const existing = await getComboById(id);
  if (!existing) return false;
  try {
    await prisma.combo.delete({ where: { id } });
    return true;
  } catch {
    return false;
  }
}
