import { getPrisma } from "../client.js";

export async function claimUnscopedWorkspace({ tenantId, userId } = {}) {
  if (!tenantId) return { claimed: 0 };
  const prisma = await getPrisma();
  const data = { tenantId, userId: userId || null };
  const [connections, nodes, pools, combos] = await Promise.all([
    prisma.providerConnection.updateMany({ where: { tenantId: null }, data }),
    prisma.providerNode.updateMany({ where: { tenantId: null }, data }),
    prisma.proxyPool.updateMany({ where: { tenantId: null }, data }),
    prisma.combo.updateMany({ where: { tenantId: null }, data }),
  ]);
  const kvScopes = ["modelAliases", "customModels", "disabledModels"];
  for (const scope of kvScopes) {
    const rows = await prisma.kv.findMany({ where: { scope } });
    for (const row of rows) {
      if (String(row.key || "").includes(":")) continue;
      const nextKey = `${tenantId}:${row.key}`;
      const existing = await prisma.kv.findFirst({ where: { scope, key: nextKey } });
      if (!existing) {
        await prisma.kv.create({ data: { scope, key: nextKey, value: row.value } });
      }
      await prisma.kv.deleteMany({ where: { scope, key: row.key } });
    }
  }
  return {
    claimed: (connections.count || 0) + (nodes.count || 0) + (pools.count || 0) + (combos.count || 0),
  };
}
