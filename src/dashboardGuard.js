import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { getSettings, validateApiKey, getUserById } from "@/lib/localDb";
import { getConsistentMachineId } from "@/shared/utils/machineId";
import { getDashboardAuthSession, verifyDashboardAuthToken } from "@/lib/auth/dashboardSession";
import { isBifrostOnlyAuth } from "@/lib/auth/bifrost";
import { permissionsFromUser, fullPermissions } from "@/lib/auth/accessControl";
import { isBifrostAdminRole } from "@/lib/auth/bifrost";
import { canOpenAdminDashboard, canOpenWorkspace } from "@/lib/auth/adminAccess";
import { hasTrustedPeerHeaders } from "@/lib/auth/trustedPeer";

const CLI_TOKEN_HEADER = "x-9r-cli-token";
const CLI_TOKEN_SALT = "9r-cli-auth";

let cachedCliToken = null;
async function getCliToken() {
  if (!cachedCliToken) cachedCliToken = await getConsistentMachineId(CLI_TOKEN_SALT);
  return cachedCliToken;
}

export async function hasValidCliToken(request) {
  const token = request.headers.get(CLI_TOKEN_HEADER);
  if (!token) return false;
  const provided = Buffer.from(token);
  const expected = Buffer.from(await getCliToken());
  return provided.length === expected.length && timingSafeEqual(provided, expected);
}

const PUBLIC_API_PATHS = [
  "/api/health",
  "/api/init",
  "/api/locale",
  // All /api/auth/* are reachable without a session cookie. Sensitive sub-routes
  // (change-password, totp/setup, passkeys register) enforce auth themselves.
  // LOCAL_ONLY still applies first (e.g. /api/auth/reset-password).
  "/api/auth",
  "/api/version",
  "/api/settings/require-login",
  "/api/share",
];

// Public top-level prefixes (LLM API endpoints with their own API key auth).
// Keep root-level rewrites here too: middleware runs before Next.js rewrites.
const PUBLIC_PREFIXES = ["/v1", "/v1beta", "/api/v1", "/api/v1beta", "/codex", "/responses"];

const ALWAYS_PROTECTED = [
  "/api/shutdown",
  "/api/settings/database",
  "/api/version/shutdown",
  "/api/version/update",
  "/api/oauth/cursor/auto-import",
  "/api/oauth/kiro/auto-import",
  "/api/oauth/zed/auto-import",
  "/api/oauth/minimax-code/lease",
  "/api/oauth/minimax-code-global/lease",
];

// Desktop imports follow the dashboard login setting but always require a local peer.
const LOCAL_AUTO_IMPORT_PATHS = new Set([
  "/api/oauth/commandcode/auto-import",
  "/api/oauth/xiaomi-mimo/auto-import",
]);

// Routes that spawn child processes or read host secrets — restrict to localhost.
const LOCAL_ONLY_PATHS = [
  "/api/cli-tools/cowork-settings",
  "/api/cli-tools/antigravity-mitm",
  "/api/cli-tools/antigravity-desktop-settings",
  "/api/cli-tools/deepseek-harness-settings",
  "/api/cli-tools/managed/",
  "/api/mcp/",
  "/api/tunnel/tailscale-install",
  "/api/tunnel/tailscale-enable",
  "/api/tunnel/tailscale-disable",
  "/api/tunnel/tailscale-check",
  "/api/tunnel/enable",
  "/api/tunnel/disable",
  "/api/oauth/cursor/auto-import",
  "/api/oauth/kiro/auto-import",
  "/api/oauth/zed/auto-import",
  "/api/oauth/minimax-code/lease",
  "/api/oauth/minimax-code-global/lease",
  "/api/auth/reset-password",
  "/api/headroom/start",
  "/api/headroom/restart",
  "/api/headroom/stop",
  "/api/headroom/proxy",
];

const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "::1"]);

const CHANGE_PASSWORD_PATHS = [
  "/account/change-password",
  "/api/auth/change-password",
  "/api/auth/logout",
  "/api/auth/status",
];

function isLoopbackHostname(h) {
  if (!h) return false;
  let name = String(h).trim().toLowerCase();
  if (name.startsWith("[")) {
    const end = name.indexOf("]");
    if (end === -1) return false;
    name = name.slice(1, end);
  } else if (name.indexOf(":") !== -1 && name.indexOf(":") === name.lastIndexOf(":")) {
    name = name.slice(0, name.indexOf(":"));
  }
  if (name.startsWith("::ffff:")) name = name.slice(7);
  return LOOPBACK_HOSTS.has(name);
}

function isLoopbackPeer(request) {
  if (hasTrustedPeerHeaders(request)) {
    return isLoopbackHostname(request.headers.get("x-9r-real-ip"));
  }
  // Bare `next dev` forks its server, so the wrapper never loads and no peer address
  // reaches us. Host is spoofable, so this stays confined to development.
  if (process.env.NODE_ENV === "development") {
    return isLoopbackHostname(request.headers.get("host"));
  }
  return false;
}

export function isLocalRequest(request) {
  // Stamped by custom-server.js when forwarding headers exist: request came through
  // a reverse proxy, so the loopback socket is the proxy hop, not the end-user.
  if (request.headers.get("x-9r-via-proxy")) return false;
  if (!isLoopbackPeer(request)) return false;
  const origin = request.headers.get("origin");
  if (origin) {
    try {
      if (!isLoopbackHostname(new URL(origin).hostname)) return false;
    } catch { return false; }
  }
  return true;
}

export function isLocalDashboardRequest(request) {
  if (!isLocalRequest(request)) return false;
  const host = request.headers.get("host");
  if (!isLoopbackHostname(host)) return false;
  const origin = request.headers.get("origin");
  if (!origin) return request.method === "GET";
  const site = request.headers.get("sec-fetch-site");
  if (site && site !== "same-origin") return false;
  const url = new URL(origin);
  return ["http:", "https:"].includes(url.protocol) && url.host === host.toLowerCase();
}

function isPublicLlmApi(pathname) {
  return PUBLIC_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

function extractApiKey(request) {
  const authHeader = request.headers.get("Authorization");
  if (authHeader?.startsWith("Bearer ")) return authHeader.slice(7);
  const apiKeyHeader = request.headers.get("x-api-key");
  if (apiKeyHeader) return apiKeyHeader;
  const googleApiKeyHeader = request.headers.get("x-goog-api-key");
  if (googleApiKeyHeader) return googleApiKeyHeader;
  return request.nextUrl.searchParams?.get("key") || null;
}

async function hasValidApiKey(request) {
  const apiKey = extractApiKey(request);
  if (!apiKey) return false;
  return await validateApiKey(apiKey);
}

async function canAccessPublicLlmApi(request) {
  if (isLocalRequest(request)) return true;
  if (await hasValidCliToken(request)) return true;
  return await hasValidApiKey(request);
}

export async function canAccessLocalOnlyRoute(request) {
  if (await hasValidCliToken(request)) return true;
  if (isLocalRequest(request) && await isAuthenticated(request)) return true;
  return false;
}

async function resolveSession(request) {
  const token = request.cookies.get("auth_token")?.value;
  const payload = await getDashboardAuthSession(token);
  if (!payload?.authenticated) return null;

  if (payload.userId) {
    const user = await getUserById(payload.userId);
    if (!user || user.isBlocked) return null;
    return {
      authenticated: true,
      isLegacyAdmin: false,
      isAdmin: isBifrostAdminRole(user.bifrostRoles),
      userId: user.id,
      tenantId: user.tenantId || null,
      mustChangePassword: user.mustChangePassword === true,
      permissions: permissionsFromUser(user),
    };
  }

  return {
    authenticated: true,
    isLegacyAdmin: true,
    isAdmin: true,
    userId: null,
    tenantId: null,
    mustChangePassword: false,
    permissions: fullPermissions(),
  };
}

export async function hasValidDashboardToken(request) {
  const token = request.cookies?.get("auth_token")?.value;
  return await verifyDashboardAuthToken(token);
}

async function loadSettings() {
  try {
    return await getSettings();
  } catch {
    return null;
  }
}

async function isAuthenticated(request) {
  if (await hasValidDashboardToken(request)) return true;
  const settings = await loadSettings();
  if (settings && settings.requireLogin === false && !isBifrostOnlyAuth(settings)) return true;
  return false;
}

export async function requireDashboardApiAccess(request, headers) {
  if (await hasValidCliToken(request) || await isAuthenticated(request)) return null;
  return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers });
}

export function isHeadroomInstallLog(request) {
  const url = request.nextUrl ?? new URL(request.url);
  return url.searchParams.get("log") === "1";
}

export async function requireHeadroomExtrasAccess(request) {
  const headers = { "Cache-Control": "no-store" };
  const readOnly = request.method === "GET" || request.method === "HEAD";
  if (readOnly && !isHeadroomInstallLog(request)) return requireDashboardApiAccess(request, headers);

  const site = request.headers.get("sec-fetch-site");
  if ((!site || site === "same-origin") && isLocalDashboardRequest(request)) {
    return requireDashboardApiAccess(request, headers);
  }
  if (!site && !request.headers.get("origin") && isLocalRequest(request) && await hasValidCliToken(request)) return null;
  return NextResponse.json({ error: "Manage Headroom packages on the 9Router host." }, { status: 403, headers });
}

export async function requireLocalAutoImport(request) {
  if (!request || !isLocalRequest(request)) {
    return NextResponse.json(
      { found: false, error: "Auto-import is only available on the machine running 9Router." },
      { status: 403, headers: { "Cache-Control": "no-store" } }
    );
  }
  return requireDashboardApiAccess(request, { "Cache-Control": "no-store" });
}

function isPublicApi(pathname) {
  if (isPublicLlmApi(pathname)) return true;
  return PUBLIC_API_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

function sessionHasPerm(session, perm) {
  if (!session) return false;
  if (session.isLegacyAdmin) return true;
  return session.permissions?.[perm] === true;
}

function isChangePasswordAllowed(pathname) {
  return CHANGE_PASSWORD_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

function redirectLogin(request) {
  return NextResponse.redirect(new URL("/login", request.url));
}

function redirectChangePassword(request) {
  return NextResponse.redirect(new URL("/account/change-password", request.url));
}

function forbidApi(message = "Forbidden") {
  return NextResponse.json({ error: message }, { status: 403 });
}

/**
 * Enforce mustChangePassword + permission for UI and API paths.
 * Returns NextResponse to short-circuit, or null to continue.
 */
async function enforceAccessPolicies(request, pathname) {
  const session = await resolveSession(request);
  if (!session) return null;

  if (session.mustChangePassword && !isChangePasswordAllowed(pathname)) {
    if (pathname.startsWith("/api/")) {
      return forbidApi("Password change required");
    }
    return redirectChangePassword(request);
  }

  // Chat UI + chat APIs
  if (pathname.startsWith("/chat") || pathname.startsWith("/api/chat")) {
    if (!sessionHasPerm(session, "chat")) {
      if (pathname.startsWith("/api/")) return forbidApi("Missing permission: chat");
      if (canOpenAdminDashboard(session)) {
        return NextResponse.redirect(new URL("/dashboard", request.url));
      }
      if (canOpenWorkspace(session)) {
        return NextResponse.redirect(new URL("/workspace", request.url));
      }
      return redirectLogin(request);
    }
  }

  // Operator dashboard — Bifrost admin only
  if (pathname.startsWith("/dashboard")) {
    if (!canOpenAdminDashboard(session)) {
      if (canOpenWorkspace(session)) {
        const adminOnlyPages = [
          "/dashboard/cli-tools",
          "/dashboard/translator",
          "/dashboard/proxy-pools",
          "/dashboard/access-control",
          "/dashboard/settings",
          "/dashboard/console-log",
          "/dashboard/mitm",
          "/dashboard/pxpipe",
          "/dashboard/profile",
          "/dashboard/projects",
        ];
        if (adminOnlyPages.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`))) {
          return NextResponse.redirect(new URL("/workspace", request.url));
        }
        return NextResponse.redirect(new URL(pathname.replace(/^\/dashboard/, "/workspace"), request.url));
      }
      if (sessionHasPerm(session, "chat")) {
        return NextResponse.redirect(new URL("/chat", request.url));
      }
      return redirectLogin(request);
    }
  }

  if (pathname.startsWith("/workspace")) {
    if (!canOpenWorkspace(session)) {
      if (sessionHasPerm(session, "chat")) {
        return NextResponse.redirect(new URL("/chat", request.url));
      }
      return redirectLogin(request);
    }
  }

  // Account page — workspace users see it inside their console
  if (pathname === "/account" || pathname === "/account/") {
    if (canOpenAdminDashboard(session)) {
      return NextResponse.redirect(new URL("/dashboard/account", request.url));
    }
    if (canOpenWorkspace(session)) {
      return NextResponse.redirect(new URL("/workspace/account", request.url));
    }
    return null;
  }
  if (pathname.startsWith("/account")) {
    return null;
  }

  // Management APIs require dashboard (users, settings, providers, keys list for admin, etc.)
  // User-scoped keys API is allowed for any authenticated user (own keys).
  if (pathname.startsWith("/api/users") || pathname.startsWith("/api/projects")) {
    if (!canOpenAdminDashboard(session)) return forbidApi("Missing permission: admin");
  }

  if (pathname.startsWith("/api/settings")) {
    const readOnly = request.method === "GET" || request.method === "HEAD";
    if (readOnly) {
      if (!canOpenAdminDashboard(session) && !canOpenWorkspace(session)) {
        return forbidApi("Missing permission: dashboard");
      }
    } else if (!canOpenAdminDashboard(session)) {
      return forbidApi("Missing permission: admin");
    }
  }

  const adminOnlyApi = [
    "/api/proxy-pools",
    "/api/cloud",
    "/api/pricing",
    "/api/cli-tools",
    "/api/translator",
    "/api/tunnel",
  ];
  if (adminOnlyApi.some((prefix) => pathname.startsWith(prefix))) {
    if (!canOpenAdminDashboard(session)) return forbidApi("Missing permission: admin");
  }

  if (
    pathname.startsWith("/api/providers") ||
    pathname.startsWith("/api/provider-nodes") ||
    pathname.startsWith("/api/combos") ||
    pathname.startsWith("/api/models") ||
    pathname.startsWith("/api/usage") ||
    pathname.startsWith("/api/oauth") ||
    pathname.startsWith("/api/media-providers") ||
    pathname.startsWith("/api/tags") ||
    pathname.startsWith("/api/keys")
  ) {
    if (session.userId && !sessionHasPerm(session, "dashboard") && !canOpenAdminDashboard(session)) {
      return forbidApi("Missing permission: dashboard");
    }
  }

  return null;
}
// Shared with src/proxy.js — the mimo login branch must respect dashboard auth.
export { isAuthenticated };

export const __test__ = {
  isLocalRequest,
  isPublicLlmApi,
  extractApiKey,
  canAccessPublicLlmApi,
  canAccessLocalOnlyRoute,
};

export async function proxy(request) {
  const { pathname } = request.nextUrl;

  if (pathname === "/api/headroom/extras") {
    return (await requireHeadroomExtrasAccess(request)) ?? NextResponse.next();
  }

  if (LOCAL_AUTO_IMPORT_PATHS.has(pathname)) {
    return (await requireLocalAutoImport(request)) ?? NextResponse.next();
  }

  // Local-only gate for spawn-capable / host-secret routes.
  if (LOCAL_ONLY_PATHS.some((p) => pathname.startsWith(p))) {
    if (!(await canAccessLocalOnlyRoute(request))) {
      return NextResponse.json({ error: "Local only: CLI token required" }, { status: 403 });
    }
  }

  if (ALWAYS_PROTECTED.some((p) => pathname.startsWith(p))) {
    if (await hasValidCliToken(request) || await hasValidDashboardToken(request))
      return NextResponse.next();
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (isPublicLlmApi(pathname)) {
    if (await canAccessPublicLlmApi(request)) return NextResponse.next();
    return NextResponse.json({ error: "API key required for remote API access" }, { status: 401 });
  }

  if (pathname.startsWith("/api/")) {
    if (isPublicApi(pathname)) return NextResponse.next();
    if (await hasValidCliToken(request) || await isAuthenticated(request)) {
      const denied = await enforceAccessPolicies(request, pathname);
      if (denied) return denied;
      return NextResponse.next();
    }
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // Account routes (change password) — require auth
  if (pathname.startsWith("/account")) {
    const token = request.cookies.get("auth_token")?.value;
    if (!token || !(await verifyDashboardAuthToken(token))) {
      return redirectLogin(request);
    }
    const denied = await enforceAccessPolicies(request, pathname);
    if (denied) return denied;
    return NextResponse.next();
  }

  if (pathname.startsWith("/dashboard") || pathname.startsWith("/workspace") || pathname.startsWith("/chat")) {
    let requireLogin = true;
    let tunnelDashboardAccess = true;

    try {
      const settings = await loadSettings();
      if (settings) {
        requireLogin = isBifrostOnlyAuth(settings) ? true : settings.requireLogin !== false;
        tunnelDashboardAccess = settings.tunnelDashboardAccess === true;

        if (!tunnelDashboardAccess) {
          const host = (request.headers.get("host") || "").split(":")[0].toLowerCase();
          const tunnelHost = settings.tunnelUrl ? new URL(settings.tunnelUrl).hostname.toLowerCase() : "";
          const tailscaleHost = settings.tailscaleUrl ? new URL(settings.tailscaleUrl).hostname.toLowerCase() : "";
          if ((tunnelHost && host === tunnelHost) || (tailscaleHost && host === tailscaleHost)) {
            return redirectLogin(request);
          }
        }
      }
    } catch {
      // keep defaults
    }

    if (!requireLogin) return NextResponse.next();

    const token = request.cookies.get("auth_token")?.value;
    if (token) {
      if (await verifyDashboardAuthToken(token)) {
        const denied = await enforceAccessPolicies(request, pathname);
        if (denied) return denied;
        return NextResponse.next();
      }
      return redirectLogin(request);
    }

    return redirectLogin(request);
  }

  return NextResponse.next();
}
