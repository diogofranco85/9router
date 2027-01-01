import { getPrisma } from "../client.js";
import { getApiKeyById } from "./apiKeysRepo.js";
import { canOpenWorkspace } from "../../auth/adminAccess.js";

const DAY = 86400000;

function counters() {
  return { requests: 0, cost: 0, input: 0, output: 0, cached: 0, measured: 0 };
}

export async function getKeyActivity(session, id, days, now = new Date()) {
  if (!canOpenWorkspace(session) || ![7, 30, 90].includes(days)) return null;
  const key = await getApiKeyById(id);
  if (!key?.key || (!session.isLegacyAdmin && (!session.userId || key.userId !== session.userId))) return null;

  const first = Math.floor(now.getTime() / DAY) * DAY - (days - 1) * DAY;
  const timeline = Array.from({ length: days }, (_, i) => ({
    date: new Date(first + i * DAY).toISOString().slice(0, 10), ...counters(), models: new Map(),
  }));
  const current = counters();
  const previous = counters();
  const providers = new Map();
  const models = new Map();
  const prisma = await getPrisma();
  let cursor;
  // Page through matching rows only; never send credentials or request bodies to the client.
  while (true) {
    const rows = await prisma.usageHistory.findMany({
      where: {
        apiKey: { in: [...new Set([key.key, key.keyHash].filter(Boolean))] },
        timestamp: { gte: new Date(first - days * DAY), lte: now },
      },
      select: { id: true, timestamp: true, model: true, provider: true, cost: true, promptTokens: true, completionTokens: true, tokens: true },
      orderBy: { id: "asc" }, take: 1000,
      ...(cursor != null ? { cursor: { id: cursor }, skip: 1 } : {}),
    });
    for (const row of rows) {
      const day = timeline[Math.floor((row.timestamp.getTime() - first) / DAY)];
      const input = row.promptTokens;
      const output = row.completionTokens;
      const cached = row.tokens?.cached_tokens ?? row.tokens?.cache_read_input_tokens ?? row.tokens?.prompt_tokens_details?.cached_tokens;
      for (const bucket of day ? [current, day] : [previous]) {
        bucket.requests++;
        bucket.cost += row.cost;
        bucket.input += input;
        bucket.output += output;
        if (Number.isFinite(cached)) {
          bucket.measured += input;
          bucket.cached += Math.min(input, Math.max(0, cached));
        }
      }
      if (!day) continue;
      const model = row.model || "Sem modelo";
      const provider = row.provider || "Sem provedor";
      providers.set(provider, (providers.get(provider) || 0) + input + output);
      for (const group of [day.models, models]) {
        const item = group.get(model) || { name: model, requests: 0, cost: 0, tokens: 0 };
        item.requests++;
        item.cost += row.cost;
        item.tokens += input + output;
        group.set(model, item);
      }
    }
    if (rows.length < 1000) break;
    cursor = rows.at(-1).id;
  }
  return {
    name: key.name, masked: key.masked, current, previous,
    providers: [...providers].sort((a, b) => b[1] - a[1]),
    models: [...models.values()].sort((a, b) => b.tokens - a.tokens),
    timeline: timeline.map(day => ({ ...day, models: [...day.models.values()] })),
  };
}
