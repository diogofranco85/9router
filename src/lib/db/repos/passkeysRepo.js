import { v4 as uuidv4 } from "uuid";
import { getPrisma } from "../client.js";
import { toIso } from "../helpers/dates.js";

function rowToPasskey(row) {
  if (!row) return null;
  return {
    id: row.id,
    userId: row.userId,
    credentialId: row.credentialId,
    publicKey: row.publicKey,
    counter: row.counter || 0,
    transports: Array.isArray(row.transports) ? row.transports : row.transports || [],
    deviceType: row.deviceType || null,
    backedUp: row.backedUp === true,
    name: row.name || "Passkey",
    createdAt: toIso(row.createdAt),
    lastUsedAt: toIso(row.lastUsedAt),
  };
}

/** Public shape without publicKey. */
export function toPublicPasskey(passkey) {
  if (!passkey) return null;
  const { publicKey, ...rest } = passkey;
  return rest;
}

export async function listPasskeysByUserId(userId) {
  const prisma = await getPrisma();
  const rows = await prisma.userPasskey.findMany({
    where: { userId },
    orderBy: { createdAt: "asc" },
  });
  return rows.map(rowToPasskey);
}

export async function getPasskeyByCredentialId(credentialId) {
  if (!credentialId) return null;
  const prisma = await getPrisma();
  return rowToPasskey(
    await prisma.userPasskey.findUnique({ where: { credentialId } }),
  );
}

export async function createPasskey(userId, data) {
  const prisma = await getPrisma();
  const now = new Date();
  const row = await prisma.userPasskey.create({
    data: {
      id: uuidv4(),
      userId,
      credentialId: data.credentialId,
      publicKey: data.publicKey,
      counter: data.counter || 0,
      transports: data.transports || [],
      deviceType: data.deviceType || null,
      backedUp: !!data.backedUp,
      name: data.name || "Passkey",
      createdAt: now,
      lastUsedAt: null,
    },
  });
  return rowToPasskey(row);
}

export async function updatePasskeyCounter(id, counter) {
  const prisma = await getPrisma();
  const row = await prisma.userPasskey.update({
    where: { id },
    data: { counter, lastUsedAt: new Date() },
  });
  return rowToPasskey(row);
}

export async function renamePasskey(id, userId, name) {
  const prisma = await getPrisma();
  const existing = await prisma.userPasskey.findUnique({ where: { id } });
  if (!existing || existing.userId !== userId) return null;
  const row = await prisma.userPasskey.update({
    where: { id },
    data: { name: String(name || "Passkey").trim() || "Passkey" },
  });
  return rowToPasskey(row);
}

export async function deletePasskey(id, userId) {
  const prisma = await getPrisma();
  const existing = await prisma.userPasskey.findUnique({ where: { id } });
  if (!existing || existing.userId !== userId) return false;
  await prisma.userPasskey.delete({ where: { id } });
  return true;
}

export async function countPasskeysByUserId(userId) {
  const prisma = await getPrisma();
  return prisma.userPasskey.count({ where: { userId } });
}

export async function deletePasskeysByUserId(userId) {
  if (!userId) return 0;
  const prisma = await getPrisma();
  const result = await prisma.userPasskey.deleteMany({ where: { userId } });
  return result.count || 0;
}
