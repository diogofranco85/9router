const MAX_MODEL_IDS = 500;
const MAX_MODEL_ID_LENGTH = 180;

export function normalizeEnabledChatModelIds(value) {
  if (!Array.isArray(value)) return null;
  const ids = [];
  const seen = new Set();
  for (const item of value) {
    if (typeof item !== "string") continue;
    const id = item.trim().slice(0, MAX_MODEL_ID_LENGTH);
    if (!id || seen.has(id)) continue;
    seen.add(id);
    ids.push(id);
    if (ids.length >= MAX_MODEL_IDS) break;
  }
  return ids;
}

export function isChatModelEnabled(modelId, enabledModelIds) {
  if (!Array.isArray(enabledModelIds)) return true;
  if (!modelId) return false;
  return enabledModelIds.includes(modelId);
}

export function filterChatProviderGroups(groups, enabledModelIds) {
  const list = Array.isArray(groups) ? groups : [];
  if (!Array.isArray(enabledModelIds)) return list;
  const enabled = new Set(enabledModelIds);
  return list
    .map((group) => ({
      ...group,
      models: (group.models || []).filter((model) => enabled.has(model.id) || enabled.has(model.requestModel)),
    }))
    .filter((group) => group.models.length > 0);
}
