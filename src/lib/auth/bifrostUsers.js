import { countUsers, createUser, getUserByEmail, getUsers, updateUser } from "@/lib/localDb";
import { permissionsForBifrostUser, pickBifrostRoles } from "./bifrost.js";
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

  const roles = pickBifrostRoles(profile);
  let user = await getUserByEmail(normalized);
  if (user?.isBlocked) {
    const error = new Error("User is blocked");
    error.code = "oidc_user_not_allowed";
    throw error;
  }

  if (!user) {
    const userCount = await countUsers();
    const permissions = permissionsForBifrostUser({ existingUser: null, userCount, roles });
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
      });
      user = created.user;
    } catch (err) {
      if (!/already exists/i.test(String(err?.message || ""))) throw err;
      user = await getUserByEmail(normalized);
    }
  } else {
    const workspace = isGeneratedWorkspaceTenant(user) ? user : generateWorkspaceTenant();
    const patch = {};
    if (!isGeneratedWorkspaceTenant(user)) {
      patch.tenantId = workspace.tenantId;
      patch.tenantSlug = workspace.tenantSlug;
    }
    if (user.permDashboard === false) patch.permDashboard = true;
    if (name && name !== user.name) patch.name = name;
    if (bifrostUserId && bifrostUserId !== user.bifrostUserId) patch.bifrostUserId = bifrostUserId;
    if (Object.keys(patch).length) {
      user = await updateUser(user.id, patch) || { ...user, ...patch };
    }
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
    permissions: permissionsForBifrostUser({ existingUser: { ...user, permDashboard: true }, userCount: 1, roles }),
  };
}
