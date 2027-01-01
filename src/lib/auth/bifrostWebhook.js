import { createHmac, timingSafeEqual } from "node:crypto";
import { makeKv } from "@/lib/db/helpers/kvStore.js";
import { getUserByBifrostUserId, updateUser } from "@/lib/localDb";
import { permissionsForBifrostUser } from "./bifrost.js";

const webhookStore = makeKv("bifrostWebhook");

const EVENT_ALIASES = {
  "user.created": "user.created",
  "user.updated": "user.updated",
  "user.blocked": "user.blocked",
  "user.unblocked": "user.unblocked",
  "user.inactivated": "user.inactivated",
  "user.deactivated": "user.inactivated",
  "user.disabled": "user.inactivated",
  "user.password_changed": "password.changed",
  "password.changed": "password.changed",
  "role.assigned": "role.assigned",
  "user.role_assigned": "role.assigned",
  "role.removed": "role.removed",
  "user.role_removed": "role.removed",
  "login.success": "login.success",
  "login.succeeded": "login.success",
  "login.failed": "login.failed",
  "login.failure": "login.failed",
};

function blockedKey(bifrostUserId) {
  return `blocked:${bifrostUserId}`;
}

export function readBifrostWebhookSecret() {
  return String(process.env.BIFROST_WEBHOOK_SECRET || "").trim();
}

export function verifyBifrostWebhookSignature({ rawBody, signatureHeader, secret } = {}) {
  const key = String(secret || "").trim();
  const header = String(signatureHeader || "").trim();
  if (!key || !header || typeof rawBody !== "string") return false;

  const provided = header.toLowerCase().startsWith("sha256=")
    ? header.slice("sha256=".length).trim()
    : header;
  const expected = createHmac("sha256", key).update(rawBody).digest("hex");
  const left = Buffer.from(provided, "utf8");
  const right = Buffer.from(expected, "utf8");
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

export function normalizeBifrostWebhookEvent(value) {
  const raw = String(value || "").trim().toLowerCase().replace(/[\s-]+/g, "_");
  const dotted = raw.replace(/_/g, ".");
  return EVENT_ALIASES[raw] || EVENT_ALIASES[dotted] || dotted || null;
}

export async function rememberBlockedBifrostUser(bifrostUserId) {
  const id = String(bifrostUserId || "").trim();
  if (!id) return;
  await webhookStore.set(blockedKey(id), true);
}

export async function forgetBlockedBifrostUser(bifrostUserId) {
  const id = String(bifrostUserId || "").trim();
  if (!id) return;
  await webhookStore.remove(blockedKey(id));
}

export async function isBifrostUserBlocked(bifrostUserId) {
  const id = String(bifrostUserId || "").trim();
  if (!id) return false;
  return (await webhookStore.get(blockedKey(id), false)) === true;
}

async function findLocalUser(bifrostUserId, deps) {
  const id = String(bifrostUserId || "").trim();
  if (!id) return null;
  return deps.getUserByBifrostUserId(id);
}

function defaultDeps() {
  return {
    getUserByBifrostUserId,
    updateUser,
    rememberBlockedBifrostUser,
    forgetBlockedBifrostUser,
  };
}

export async function applyBifrostWebhookEvent({ payload, deps = defaultDeps() } = {}) {
  const event = normalizeBifrostWebhookEvent(payload?.event);
  const bifrostUserId = String(payload?.data?.userId || payload?.data?.user_id || "").trim();
  const user = bifrostUserId ? await findLocalUser(bifrostUserId, deps) : null;

  if (event === "user.blocked" || event === "user.inactivated") {
    if (user) {
      await deps.updateUser(user.id, { isBlocked: true });
      return { action: "blocked", event, userId: user.id };
    }
    if (bifrostUserId) {
      await deps.rememberBlockedBifrostUser(bifrostUserId);
      return { action: "blocked_pending", event, bifrostUserId };
    }
    return { action: "ignored", event };
  }

  if (event === "user.unblocked") {
    if (bifrostUserId) await deps.forgetBlockedBifrostUser(bifrostUserId);
    if (user) {
      await deps.updateUser(user.id, { isBlocked: false });
      return { action: "unblocked", event, userId: user.id };
    }
    return { action: "unblocked_pending", event, bifrostUserId };
  }

  if (event === "role.assigned" || event === "role.removed") {
    if (!user) return { action: "ignored", event, reason: "user_not_found" };
    const roles = Array.isArray(payload?.data?.roles) ? payload.data.roles : [];
    const bifrostPermissions = Array.isArray(payload?.data?.permissions) ? payload.data.permissions : [];
    const permissions = permissionsForBifrostUser({ roles, permissions: bifrostPermissions });
    await deps.updateUser(user.id, {
      permDashboard: permissions.dashboard,
      permChat: permissions.chat,
      permApi: permissions.api,
      bifrostRoles: roles,
    });
    return { action: "roles", event, userId: user.id };
  }

  if (event === "user.updated" && user) {
    const patch = {};
    if (payload?.data?.name) patch.name = String(payload.data.name).trim();
    if (Object.keys(patch).length) await deps.updateUser(user.id, patch);
    return { action: "updated", event, userId: user.id };
  }

  return { action: "acked", event: event || "unknown", bifrostUserId: bifrostUserId || null };
}
