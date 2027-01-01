import { createUser, getUserByEmail, getUsers, updateUser } from "@/lib/localDb";
import { isBifrostAdminRole, permissionsForBifrostUser, pickBifrostRoles } from "./bifrost.js";
import { isBifrostUserBlocked } from "./bifrostWebhook.js";
import { generateWorkspaceTenant, isGeneratedWorkspaceTenant } from "./workspaceTenant.js";

async function claimLegacyWorkspaceIfOwner(user) {
  if (!user?.id || !user?.tenantId) return;
  const users = await getUsers();
  const owner = users[0];
  if (!owner || owner.id !== user.id) return;
  const { claimUnscopedWorkspace } = await import("@/lib/db/repos/workspaceClaim.js");
  await claimUnscopedWorkspace({ tenantId: user.tenantId, userId: user.id });
}

export async function ensureBifrostLocalUser({ email, name, profile } = {}) {
  const normalized = String(email || "").trim().toLowerCase();
  if (!normalized || !normalized.includes("@")) {
    const error = new Error("Bifrost account has no email");
    error.code = "oidc_email_required";
    throw error;
  }

  const bifrostUserId = String(profile?.sub || "").trim() || null;
  if (bifrostUserId && await isBifrostUserBlocked(bifrostUserId)) {
    const error = new Error("User is blocked");
    error.code = "oidc_user_not_allowed";
    throw error;
  }

  const permissions = permissionsForBifrostUser({ profile });
  const bifrostRoles = pickBifrostRoles(profile);
  let user = await getUserByEmail(normalized);
  if (user?.isBlocked) {
    const error = new Error("User is blocked");
    error.code = "oidc_user_not_allowed";
    throw error;
  }

  let createdNow = false;
  if (!user) {
    const workspace = generateWorkspaceTenant();
    try {
      const created = await createUser({
        email: normalized,
        name: name || null,
        mustChangePassword: false,
        permDashboard: permissions.dashboard,
        permChat: permissions.chat,
        permApi: permissions.api,
        tenantId: workspace.tenantId,
        tenantSlug: workspace.tenantSlug,
        bifrostUserId,
        bifrostRoles,
      });
      user = created.user;
      createdNow = true;
    } catch (err) {
      if (!/already exists/i.test(String(err?.message || ""))) throw err;
      user = await getUserByEmail(normalized);
    }
  }

  if (user && !createdNow) {
    const workspace = isGeneratedWorkspaceTenant(user) ? user : generateWorkspaceTenant();
    const patch = {
      permDashboard: permissions.dashboard,
      permChat: permissions.chat,
      permApi: permissions.api,
      bifrostRoles,
    };
    if (!isGeneratedWorkspaceTenant(user)) {
      patch.tenantId = workspace.tenantId;
      patch.tenantSlug = workspace.tenantSlug;
    }
    if (name && name !== user.name) patch.name = name;
    if (bifrostUserId && bifrostUserId !== user.bifrostUserId) patch.bifrostUserId = bifrostUserId;
    user = await updateUser(user.id, patch) || { ...user, ...patch };
  }

  if (!user || user.isBlocked) {
    const error = new Error("User is blocked");
    error.code = "oidc_user_not_allowed";
    throw error;
  }

  await claimLegacyWorkspaceIfOwner(user).catch(() => {});

  return {
    user,
    tenant: { tenantId: user.tenantId, tenantSlug: user.tenantSlug },
    permissions: {
      ...permissions,
      admin: isBifrostAdminRole(bifrostRoles),
    },
  };
}
