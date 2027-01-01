import { getPrisma } from "../client.js";
import { asJson, toIso } from "../helpers/dates.js";
import { normalizeEnabledChatModelIds } from "../../chatModelPreferences.js";

function rowToPreference(row) {
  if (!row) return { userId: null, enabledModelIds: null, updatedAt: null };
  return {
    userId: row.userId,
    enabledModelIds: normalizeEnabledChatModelIds(asJson(row.enabledModelIds, null)),
    updatedAt: toIso(row.updatedAt),
  };
}

export async function getChatUserPreference(userId) {
  if (!userId) return { userId: null, enabledModelIds: null, updatedAt: null };
  const prisma = await getPrisma();
  const row = await prisma.chatUserPreference.findUnique({ where: { userId } });
  if (!row) return { userId, enabledModelIds: null, updatedAt: null };
  return rowToPreference(row);
}

export async function saveChatUserPreference(userId, enabledModelIds) {
  if (!userId) throw new Error("Somente usuários registrados podem salvar modelos do chat");
  const ids = normalizeEnabledChatModelIds(enabledModelIds);
  if (!ids || ids.length === 0) {
    throw new Error("Escolha pelo menos um modelo");
  }
  const prisma = await getPrisma();
  const now = new Date();
  const row = await prisma.chatUserPreference.upsert({
    where: { userId },
    create: {
      userId,
      enabledModelIds: ids,
      updatedAt: now,
    },
    update: {
      enabledModelIds: ids,
      updatedAt: now,
    },
  });
  return rowToPreference(row);
}
