import {
  isAnthropicCompatibleProvider,
  isOpenAICompatibleProvider,
} from "@/shared/constants/providers";

export function normalizeChatStaticModel(model, connection) {
  if (!model?.id) return null;
  const requestModel = `${connection.provider}/${model.id}`;
  return {
    id: requestModel,
    requestModel,
    name: model.name || model.id,
    providerId: connection.provider,
  };
}

export function normalizeChatLiveModel(model, connection) {
  const rawId = typeof model === "string" ? model : model?.id || model?.name || model?.model || "";
  if (!rawId) return null;
  const displayName = typeof model === "string"
    ? model
    : model?.name || model?.displayName || rawId;
  let requestModel = rawId;
  const isCompatible =
    isOpenAICompatibleProvider(connection.provider) ||
    isAnthropicCompatibleProvider(connection.provider);
  if (isCompatible ? !rawId.includes("/") : !rawId.startsWith(`${connection.provider}/`)) {
    requestModel = `${connection.provider}/${rawId}`;
  }
  return {
    id: requestModel,
    requestModel,
    name: displayName,
    providerId: connection.provider,
  };
}

export function dedupeChatModels(models) {
  const map = new Map();
  for (const model of models) {
    if (!model?.id) continue;
    if (!map.has(model.id)) map.set(model.id, model);
  }
  return Array.from(map.values());
}

export function mergeChatProviderModels({ connection, staticModels = [], liveModels = [] } = {}) {
  const live = (liveModels || [])
    .map((model) => normalizeChatLiveModel(model, connection))
    .filter(Boolean);
  const source = live.length > 0
    ? live
    : (staticModels || []).map((model) => normalizeChatStaticModel(model, connection)).filter(Boolean);
  return dedupeChatModels(source).sort((a, b) => a.name.localeCompare(b.name));
}
