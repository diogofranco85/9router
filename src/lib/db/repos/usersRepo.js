import { v4 as uuidv4 } from "uuid";
import bcrypt from "bcryptjs";
import crypto from "node:crypto";
import { getPrisma } from "../client.js";
import { toDate, toIso } from "../helpers/dates.js";
import { limitFromColumns, limitToColumns } from "../helpers/limits.js";
import { generateWorkspaceTenant } from "../../auth/workspaceTenant.js";

function normalizeEmail(email) {
  return String(email || "").trim().toLowerCase();
}

function rowToUser(row, { includeHash = false, includeTotpSecret = false } = {}) {
  if (!row) return null;
  const user = {
    id: row.id,
    email: row.email,
    name: row.name || null,
    mustChangePassword: row.mustChangePassword === true,
    isBlocked: row.isBlocked === true,
    permDashboard: row.permDashboard !== false,
    permChat: row.permChat !== false,
    permApi: row.permApi !== false,
    projectId: row.projectId || null,
    tenantId: row.tenantId || null,
    tenantSlug: row.tenantSlug || null,
    bifrostUserId: row.bifrostUserId || null,
    bifrostRoles: Array.isArray(row.bifrostRoles) ? row.bifrostRoles : [],
    limit: limitFromColumns(row),
    expiresAt: toIso(row.expiresAt),
    totpEnabled: row.totpEnabled === true,
    totpUpdatedAt: toIso(row.totpUpdatedAt),
    createdAt: toIso(row.createdAt),
    updatedAt: toIso(row.updatedAt),
  };
  if (includeHash) user.passwordHash = row.passwordHash;
  if (includeTotpSecret) user.totpSecret = row.totpSecret || null;
  return user;
}

export function generateRandomPassword(length = 16) {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%";
  const bytes = crypto.randomBytes(length);
  let out = "";
  for (let i = 0; i < length; i++) {
    out += alphabet[bytes[i] % alphabet.length];
  }
  return out;
}

export async function hashPassword(password) {
  const salt = await bcrypt.genSalt(10);
  return bcrypt.hash(password, salt);
}

export async function verifyUserPassword(user, password) {
  if (!user?.passwordHash || typeof password !== "string" || !password) return false;
  return bcrypt.compare(password, user.passwordHash);
}

export async function countUsers() {
  const prisma = await getPrisma();
  return prisma.user.count();
}

export async function countDashboardUsers({ excludeUserId = null } = {}) {
  const prisma = await getPrisma();
  return prisma.user.count({
    where: {
      isBlocked: false,
      permDashboard: true,
      ...(excludeUserId ? { id: { not: excludeUserId } } : {}),
    },
  });
}

export async function getUsers() {
  const prisma = await getPrisma();
  const rows = await prisma.user.findMany({ orderBy: { createdAt: "asc" } });
  return rows.map((r) => rowToUser(r));
}

export async function getUserById(id, { includeHash = false, includeTotpSecret = false } = {}) {
  const prisma = await getPrisma();
  return rowToUser(await prisma.user.findUnique({ where: { id } }), {
    includeHash,
    includeTotpSecret,
  });
}

export async function getUserByBifrostUserId(bifrostUserId) {
  const prisma = await getPrisma();
  const id = String(bifrostUserId || "").trim();
  if (!id) return null;
  return rowToUser(await prisma.user.findFirst({ where: { bifrostUserId: id } }));
}

export async function getUserByEmail(email, { includeHash = false, includeTotpSecret = false } = {}) {
  const prisma = await getPrisma();
  const normalized = normalizeEmail(email);
  if (!normalized) return null;
  return rowToUser(
    await prisma.user.findUnique({ where: { email: normalized } }),
    { includeHash, includeTotpSecret },
  );
}

/**
 * Create a user. Returns { user, plainPassword } — plainPassword only when generated.
 */
export async function createUser({
  email,
  name = null,
  password = null,
  permDashboard = true,
  permChat = true,
  permApi = true,
  projectId = null,
  tenantId = null,
  tenantSlug = null,
  bifrostUserId = null,
  bifrostRoles = [],
  mustChangePassword = true,
  isBlocked = false,
  limit = null,
  expiresAt = null,
} = {}) {
  const normalized = normalizeEmail(email);
  if (!normalized || !normalized.includes("@")) {
    throw new Error("A valid email is required");
  }

  const plainPassword = password || generateRandomPassword();
  const passwordHash = await hashPassword(plainPassword);
  const now = new Date();
  const id = uuidv4();
  const workspace = tenantId && tenantSlug ? { tenantId, tenantSlug } : generateWorkspaceTenant();
  const limitCols = limitToColumns(limit || null);

  const prisma = await getPrisma();
  try {
    const row = await prisma.user.create({
      data: {
        id,
        email: normalized,
        name: name ? String(name).trim() : null,
        passwordHash,
        mustChangePassword: mustChangePassword !== false,
        isBlocked: isBlocked === true,
        permDashboard: permDashboard !== false,
        permChat: permChat !== false,
        permApi: permApi !== false,
        projectId: projectId || null,
        tenantId: workspace.tenantId,
        tenantSlug: workspace.tenantSlug,
        bifrostUserId: bifrostUserId || null,
        bifrostRoles: Array.isArray(bifrostRoles) ? bifrostRoles : [],
        ...limitCols,
        expiresAt: expiresAt ? toDate(expiresAt) : null,
        createdAt: now,
        updatedAt: now,
      },
    });

    return {
      user: rowToUser(row),
      plainPassword,
    };
  } catch (err) {
    if (String(err?.code) === "P2002" || /unique/i.test(String(err?.message || ""))) {
      throw new Error("A user with this email already exists");
    }
    throw err;
  }
}

export async function updateUser(id, data = {}) {
  const prisma = await getPrisma();
  return prisma.$transaction(async (tx) => {
    const row = await tx.user.findUnique({ where: { id } });
    if (!row) return null;

    const current = rowToUser(row);
    const nextLimit = data.limit !== undefined ? data.limit : current.limit;
    const nextExpiresAt =
      data.expiresAt !== undefined ? data.expiresAt : current.expiresAt;
    const limitCols = limitToColumns(nextLimit || null);

    const next = {
      name: data.name !== undefined ? (data.name ? String(data.name).trim() : null) : row.name,
      mustChangePassword:
        data.mustChangePassword !== undefined ? !!data.mustChangePassword : row.mustChangePassword,
      isBlocked: data.isBlocked !== undefined ? !!data.isBlocked : row.isBlocked,
      permDashboard: data.permDashboard !== undefined ? !!data.permDashboard : row.permDashboard,
      permChat: data.permChat !== undefined ? !!data.permChat : row.permChat,
      permApi: data.permApi !== undefined ? !!data.permApi : row.permApi,
      projectId: data.projectId !== undefined ? (data.projectId || null) : row.projectId,
      tenantId: data.tenantId !== undefined ? (data.tenantId || null) : row.tenantId,
      tenantSlug: data.tenantSlug !== undefined ? (data.tenantSlug || null) : row.tenantSlug,
      bifrostUserId: data.bifrostUserId !== undefined ? (data.bifrostUserId || null) : row.bifrostUserId,
      bifrostRoles: data.bifrostRoles !== undefined ? data.bifrostRoles : (row.bifrostRoles || []),
      passwordHash: data.passwordHash !== undefined ? data.passwordHash : row.passwordHash,
      ...limitCols,
      expiresAt: nextExpiresAt ? toDate(nextExpiresAt) : null,
      updatedAt: new Date(),
    };

    const updated = await tx.user.update({
      where: { id },
      data: next,
    });
    return rowToUser(updated);
  });
}

export async function setUserPassword(id, plainPassword, { mustChangePassword = false } = {}) {
  if (!plainPassword || String(plainPassword).length < 6) {
    throw new Error("Password must be at least 6 characters");
  }
  const passwordHash = await hashPassword(plainPassword);
  return updateUser(id, { passwordHash, mustChangePassword });
}

/**
 * Reset to a new random password. Returns { user, plainPassword }.
 */
export async function resetUserPassword(id) {
  const plainPassword = generateRandomPassword();
  const user = await setUserPassword(id, plainPassword, { mustChangePassword: true });
  if (!user) return null;
  return { user, plainPassword };
}

export async function deleteUser(id) {
  const prisma = await getPrisma();
  try {
    await prisma.userPasskey.deleteMany({ where: { userId: id } }).catch(() => {});
    await prisma.user.delete({ where: { id } });
    return true;
  } catch {
    return false;
  }
}

/** Store a pending TOTP secret (not enabled until verified). */
export async function setUserTotpSecret(id, secret) {
  const prisma = await getPrisma();
  const updated = await prisma.user.update({
    where: { id },
    data: {
      totpSecret: secret,
      totpEnabled: false,
      totpUpdatedAt: new Date(),
      updatedAt: new Date(),
    },
  });
  return rowToUser(updated, { includeTotpSecret: true });
}

export async function enableUserTotp(id) {
  const prisma = await getPrisma();
  const row = await prisma.user.findUnique({ where: { id } });
  if (!row?.totpSecret) throw new Error("No TOTP secret to enable");
  const updated = await prisma.user.update({
    where: { id },
    data: {
      totpEnabled: true,
      totpUpdatedAt: new Date(),
      updatedAt: new Date(),
    },
  });
  return rowToUser(updated);
}

export async function disableUserTotp(id) {
  const prisma = await getPrisma();
  const updated = await prisma.user.update({
    where: { id },
    data: {
      totpSecret: null,
      totpEnabled: false,
      totpUpdatedAt: new Date(),
      updatedAt: new Date(),
    },
  });
  return rowToUser(updated);
}
