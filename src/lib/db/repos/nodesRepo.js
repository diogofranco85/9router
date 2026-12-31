import { v4 as uuidv4 } from "uuid";
import { getPrisma } from "../client.js";
import { asObject, toDate, toIso } from "../helpers/dates.js";
import { getWorkspaceScope, resourceBelongsToWorkspace } from "../../auth/workspaceTenant.js";

function rowToNode(row) {
  if (!row) return null;
  const extra = asObject(row.data);
  return {
    ...extra,
    id: row.id,
    type: row.type,
    name: row.name,
    tenantId: row.tenantId || extra.tenantId || null,
    userId: row.userId || extra.userId || null,
    createdAt: toIso(row.createdAt),
    updatedAt: toIso(row.updatedAt),
  };
}

function nodeToData(n) {
  const { id, type, name, tenantId, userId, createdAt, updatedAt, ...rest } = n;
  return {
    id,
    type: type ?? null,
    name: name ?? null,
    tenantId: tenantId || null,
    userId: userId || null,
    data: rest,
    createdAt: toDate(createdAt),
    updatedAt: toDate(updatedAt),
  };
}

async function upsertNode(tx, n) {
  const r = nodeToData(n);
  await tx.providerNode.upsert({
    where: { id: r.id },
    create: r,
    update: {
      type: r.type,
      name: r.name,
      tenantId: r.tenantId,
      userId: r.userId,
      data: r.data,
      updatedAt: r.updatedAt,
    },
  });
}

async function assertNodeAccess(node) {
  if (!node) return null;
  const scope = await getWorkspaceScope();
  return resourceBelongsToWorkspace(node, scope) ? node : null;
}

export async function getProviderNodes(filter = {}) {
  const prisma = await getPrisma();
  const scope = await getWorkspaceScope();
  const where = {};
  if (filter.type) where.type = filter.type;
  if (scope?.tenantId) where.tenantId = scope.tenantId;
  const rows = await prisma.providerNode.findMany({ where });
  return rows.map(rowToNode);
}

export async function getProviderNodeById(id) {
  const prisma = await getPrisma();
  return assertNodeAccess(rowToNode(await prisma.providerNode.findUnique({ where: { id } })));
}

export async function createProviderNode(data) {
  const prisma = await getPrisma();
  const scope = await getWorkspaceScope();
  const now = new Date().toISOString();
  const node = {
    id: data.id || uuidv4(),
    type: data.type,
    name: data.name,
    prefix: data.prefix,
    apiType: data.apiType,
    baseUrl: data.baseUrl,
    tenantId: data.tenantId || scope?.tenantId || null,
    userId: data.userId || scope?.userId || null,
    createdAt: now,
    updatedAt: now,
  };
  await upsertNode(prisma, node);
  return node;
}

export async function updateProviderNode(id, data) {
  const prisma = await getPrisma();
  return prisma.$transaction(async (tx) => {
    const row = await tx.providerNode.findUnique({ where: { id } });
    const existing = await assertNodeAccess(rowToNode(row));
    if (!existing) return null;
    const merged = { ...existing, ...data, updatedAt: new Date().toISOString() };
    await upsertNode(tx, merged);
    return merged;
  });
}

export async function deleteProviderNode(id) {
  const prisma = await getPrisma();
  return prisma.$transaction(async (tx) => {
    const row = await tx.providerNode.findUnique({ where: { id } });
    const removed = await assertNodeAccess(rowToNode(row));
    if (!removed) return null;
    await tx.providerNode.delete({ where: { id } });
    return removed;
  });
}
