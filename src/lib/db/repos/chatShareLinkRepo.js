import { v4 as uuidv4 } from "uuid";
import { getPrisma } from "../client.js";
import { asJson, toIso } from "../helpers/dates.js";
import { getChatSessionById } from "./chatRepo.js";
import { getUserById } from "./usersRepo.js";
import {
  createShareToken,
  hashShareToken,
  isShareExpired,
  publicShareMeta,
  publicShareOwner,
  publicSharePayload,
  resolveShareExpiry,
  sanitizeShareSnapshot,
} from "../../chatShareLink.js";

function canAccessSession(userId, session) {
  if (!session) return false;
  if (!userId) return true;
  if (!session.ownerUserId) return true;
  return session.ownerUserId === userId;
}

export async function createChatShareLink({
  ownerUserId,
  sourceSessionId,
  visibility,
  ttl,
} = {}) {
  if (!ownerUserId) throw new Error("Somente usuários registrados podem compartilhar chats");
  if (!sourceSessionId) throw new Error("Chat é obrigatório");

  const session = await getChatSessionById(sourceSessionId);
  if (!session || !canAccessSession(ownerUserId, session)) {
    throw new Error("Chat não encontrado");
  }

  const expiry = resolveShareExpiry(visibility, ttl);
  const snapshot = sanitizeShareSnapshot(session.messages);
  if (snapshot.length === 0) throw new Error("Não há mensagens para compartilhar");

  const token = createShareToken();
  const prisma = await getPrisma();
  const row = await prisma.chatShareLink.create({
    data: {
      id: uuidv4(),
      tokenHash: hashShareToken(token),
      ownerUserId,
      sourceSessionId,
      visibility: expiry.visibility,
      expiresAt: expiry.expiresAt,
      snapshot,
      createdAt: new Date(),
    },
  });

  return {
    token,
    path: `/share/${token}`,
    visibility: row.visibility,
    expiresAt: row.expiresAt ? toIso(row.expiresAt) : null,
  };
}

export async function deleteChatShareLinksForSession(sessionId) {
  if (!sessionId) return 0;
  const prisma = await getPrisma();
  const result = await prisma.chatShareLink.deleteMany({
    where: { sourceSessionId: sessionId },
  });
  return result.count || 0;
}

export async function getPublicChatShare(token) {
  if (!token || typeof token !== "string") return { status: "missing" };
  const prisma = await getPrisma();
  const row = await prisma.chatShareLink.findUnique({
    where: { tokenHash: hashShareToken(token) },
  });
  if (!row) return { status: "missing" };
  if (isShareExpired(row.expiresAt)) return { status: "expired" };
  const owner = row.ownerUserId ? await getUserById(row.ownerUserId) : null;
  return {
    status: "ok",
    ...publicSharePayload({ snapshot: asJson(row.snapshot, []) }),
    sharedBy: publicShareOwner(owner),
    ...publicShareMeta(row),
  };
}
