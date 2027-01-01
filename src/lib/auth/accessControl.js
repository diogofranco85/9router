import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { getDashboardAuthSession } from "@/lib/auth/dashboardSession";
import { getSettings, getUserById, countUsers, updateUser } from "@/lib/localDb";
import { generateWorkspaceTenant, isGeneratedWorkspaceTenant } from "@/lib/auth/workspaceTenant";
import { isBifrostAdminRole } from "@/lib/auth/bifrost";
import { pickOidcAvatarUrl } from "@/lib/auth/oidcProfile";

export const PERMS = {
  dashboard: "dashboard",
  chat: "chat",
  api: "api",
};

export function permissionsFromUser(user) {
  return {
    dashboard: user?.permDashboard !== false,
    chat: user?.permChat !== false,
    api: user?.permApi !== false,
  };
}

export function fullPermissions() {
  return { dashboard: true, chat: true, api: true };
}

/**
 * Resolve auth session from cookie store or request.
 * Returns normalized session shape or null.
 */
export async function getAccessSession(request = null) {
  let token = null;
  if (request?.cookies?.get) {
    token = request.cookies.get("auth_token")?.value || null;
  } else {
    const cookieStore = await cookies();
    token = cookieStore.get("auth_token")?.value || null;
  }
  const payload = await getDashboardAuthSession(token);
  if (!payload?.authenticated) return null;

  if (payload.userId) {
    let user = await getUserById(payload.userId);
    if (!user || user.isBlocked) return null;
    if (!isGeneratedWorkspaceTenant(user)) {
      const workspace = generateWorkspaceTenant();
      user = await updateUser(user.id, {
        tenantId: workspace.tenantId,
        tenantSlug: workspace.tenantSlug,
      }) || { ...user, ...workspace };
      try {
        const { getUsers } = await import("@/lib/localDb");
        const users = await getUsers();
        if (users[0]?.id === user.id) {
          const { claimUnscopedWorkspace } = await import("@/lib/db/repos/workspaceClaim.js");
          await claimUnscopedWorkspace({ tenantId: user.tenantId, userId: user.id });
        }
      } catch {
        // Claiming leftover shared resources is best-effort on first scoped session.
      }
    }
    return {
      authenticated: true,
      isLegacyAdmin: false,
      userId: user.id,
      email: user.email,
      name: (payload.oidc && payload.oidcName) || user.name,
      avatarUrl: pickOidcAvatarUrl({ picture: payload.oidcAvatar }),
      mustChangePassword: user.mustChangePassword === true,
      permissions: permissionsFromUser(user),
      isAdmin: isBifrostAdminRole(user.bifrostRoles),
      oidc: !!payload.oidc,
      tenantId: user.tenantId || payload.oidcTenantId || null,
      tenantSlug: user.tenantSlug || payload.oidcTenantSlug || null,
      user,
    };
  }

  // Shared password / OIDC / SAML session
  return {
    authenticated: true,
    isLegacyAdmin: true,
    isAdmin: true,
    userId: null,
    email: payload.oidcEmail || payload.samlEmail || null,
    name: payload.oidcName || payload.samlName || null,
    avatarUrl: pickOidcAvatarUrl({ picture: payload.oidcAvatar }),
    mustChangePassword: false,
    permissions: fullPermissions(),
    oidc: !!payload.oidc,
    saml: !!payload.saml,
    tenantId: payload.oidcTenantId || null,
    tenantSlug: payload.oidcTenantSlug || null,
    user: null,
  };
}

export function hasPerm(session, perm) {
  if (!session?.authenticated) return false;
  if (session.isLegacyAdmin) return true;
  return session.permissions?.[perm] === true;
}

export function canManageUsers(session) {
  return session?.isLegacyAdmin === true || session?.isAdmin === true;
}

export async function isEnvPasswordBlocked() {
  const settings = await getSettings();
  if (!settings.accessControlEnabled) return false;
  if (!settings.blockEnvPassword) return false;
  const n = await countUsers();
  return n >= 1;
}

export function jsonUnauthorized(message = "Unauthorized") {
  return NextResponse.json({ error: message }, { status: 401 });
}

export function jsonForbidden(message = "Forbidden") {
  return NextResponse.json({ error: message }, { status: 403 });
}

/**
 * Gate an API route: require authenticated session with optional permission.
 * Returns { session } or a NextResponse error.
 */
export async function requireSession({ perm = null, allowMustChange = false } = {}) {
  const session = await getAccessSession();
  if (!session) return { error: jsonUnauthorized() };
  if (session.mustChangePassword && !allowMustChange) {
    return { error: jsonForbidden("Password change required") };
  }
  if (perm && !hasPerm(session, perm)) {
    return { error: jsonForbidden(`Missing permission: ${perm}`) };
  }
  return { session };
}
