import {
  hasAnyPermission,
  hasAnyRole,
  hasRole,
  permissionsFromClaims,
  rolesFromClaims,
} from "@frani-ai/auth-sdk";

const BIFROST_HOSTS = new Set([
  "accounts.frani.com.br",
  "identity.frani.com.br",
  "identity-hml.frani.com.br",
]);

const BIFROST_ADMIN_ROLES = ["admin", "owner", "administrador"];
const BIFROST_FEATURE_ACTIONS = ["read", "use", "access"];
const BIFROST_FEATURES = ["dashboard", "chat", "api"];

export const BIFROST_DEFAULT_SCOPES = "openid profile email offline_access";
export const BIFROST_LOGIN_LABEL = "Entrar com Bifrost";
export const BIFROST_COOKIE_NAMES = {
  idToken: "oidc_id_token",
  refreshToken: "oidc_refresh_token",
};

function trimTrailingSlashes(value) {
  return (value || "").trim().replace(/\/+$/, "");
}

export function isBifrostIssuer(issuerUrl) {
  try {
    const url = new URL(trimTrailingSlashes(issuerUrl));
    if (url.protocol !== "https:") return false;
    if (!BIFROST_HOSTS.has(url.hostname.toLowerCase())) return false;
    return /^\/org\/[^/]+$/.test(url.pathname);
  } catch {
    return false;
  }
}

export function isSafeBifrostLogoutUrl(value) {
  if (!value || value === "/login") return value === "/login";
  try {
    const url = new URL(value);
    if (url.protocol !== "https:") return false;
    if (!BIFROST_HOSTS.has(url.hostname.toLowerCase())) return false;
    return /^\/org\/[^/]+\/oauth\/end_session$/.test(url.pathname);
  } catch {
    return false;
  }
}

export function isBifrostOnlyAuth(settings = {}) {
  return !!readBifrostEnvConfig() || isBifrostIssuer(settings?.oidcIssuerUrl || "");
}

const TENANT_SLUG_RE = /^[a-z0-9](?:[a-z0-9_-]{0,62}[a-z0-9])?$/;

export function normalizeBifrostTenantSlug(value) {
  const slug = String(value || "").trim().toLowerCase();
  if (!slug || !TENANT_SLUG_RE.test(slug)) return null;
  return slug;
}

export function pickBifrostOrgSlug(issuerUrl) {
  try {
    if (!isBifrostIssuer(issuerUrl)) return null;
    const match = new URL(trimTrailingSlashes(issuerUrl)).pathname.match(/^\/org\/([^/]+)$/);
    return match ? decodeURIComponent(match[1]) : null;
  } catch {
    return null;
  }
}

export function pickBifrostTenant(profile = {}) {
  const nested = profile?.tenant && typeof profile.tenant === "object" ? profile.tenant : null;
  const tenantId = String(
    profile?.tenantId || profile?.tenant_id || nested?.id || nested?.tenantId || "",
  ).trim() || null;
  const rawSlug = profile?.tenantSlug
    || profile?.tenant_slug
    || nested?.slug
    || nested?.tenantSlug
    || (typeof profile?.tenant === "string" ? profile.tenant : "");
  const tenantSlug = normalizeBifrostTenantSlug(rawSlug)
    || String(rawSlug || "").trim()
    || null;
  return { tenantId, tenantSlug };
}

export function isBifrostAdminRole(roles = []) {
  return hasAnyRole(
    (Array.isArray(roles) ? roles : []).map((role) => String(role || "").trim()).filter(Boolean),
    BIFROST_ADMIN_ROLES,
  );
}

export function pickBifrostRoles(profile = {}) {
  const fromSdk = rolesFromClaims(profile);
  if (fromSdk.length) return fromSdk.map((role) => role.trim()).filter(Boolean);
  const raw = Array.isArray(profile?.realm_access?.roles) ? profile.realm_access.roles : [];
  return raw.map((role) => String(role || "").trim()).filter(Boolean);
}

export function pickBifrostPermissions(profile = {}) {
  return permissionsFromClaims(profile).map((permission) => permission.trim()).filter(Boolean);
}

function collectBifrostRoles({ profile = null, roles = [] } = {}) {
  const merged = [
    ...pickBifrostRoles(profile || {}),
    ...(Array.isArray(roles) ? roles : []),
  ];
  return [...new Set(merged.map((role) => String(role || "").trim()).filter(Boolean))];
}

function collectBifrostPermissions({ profile = null, permissions = [] } = {}) {
  const merged = [
    ...pickBifrostPermissions(profile || {}),
    ...(Array.isArray(permissions) ? permissions : []),
  ];
  return [...new Set(merged.map((permission) => String(permission || "").trim()).filter(Boolean))];
}

function featureGranted(permissions, roles, resource) {
  if (hasRole(roles, resource)) return true;
  return hasAnyPermission(
    permissions,
    BIFROST_FEATURE_ACTIONS.map((action) => ({ resource, action })),
  );
}

export function permissionsForBifrostUser({ profile = null, roles = [], permissions = [] } = {}) {
  const resolvedRoles = collectBifrostRoles({ profile, roles });
  const resolvedPermissions = collectBifrostPermissions({ profile, permissions });
  if (hasAnyRole(resolvedRoles, BIFROST_ADMIN_ROLES)) {
    return { dashboard: true, chat: true, api: true };
  }
  return Object.fromEntries(
    BIFROST_FEATURES.map((resource) => [
      resource,
      featureGranted(resolvedPermissions, resolvedRoles, resource),
    ]),
  );
}

export function destinationForBifrostPermissions(permissions = {}) {
  if (permissions.admin === true) return "/dashboard";
  if (permissions.dashboard === true) return "/workspace";
  if (permissions.chat === true) return "/chat";
  return "/account";
}

export function readBifrostEnvConfig() {
  const issuerUrl = trimTrailingSlashes(process.env.BIFROST_ISSUER);
  const clientId = (process.env.BIFROST_CLIENT_ID || "").trim();
  const clientSecret = (process.env.BIFROST_CLIENT_SECRET || "").trim();
  if (!issuerUrl || !clientId || !clientSecret || !isBifrostIssuer(issuerUrl)) return null;

  return {
    issuerUrl,
    clientId,
    clientSecret,
    scopes: (process.env.BIFROST_SCOPES || BIFROST_DEFAULT_SCOPES).trim() || BIFROST_DEFAULT_SCOPES,
    loginLabel: (process.env.BIFROST_LOGIN_LABEL || BIFROST_LOGIN_LABEL).trim() || BIFROST_LOGIN_LABEL,
    redirectUri: (process.env.BIFROST_REDIRECT_URI || "").trim(),
    fromEnv: true,
  };
}

export function withBifrostScopes(scopes, issuerUrl) {
  const normalized = (scopes || "").trim();
  if (!isBifrostIssuer(issuerUrl)) return normalized;
  const parts = new Set((normalized || BIFROST_DEFAULT_SCOPES).split(/\s+/).filter(Boolean));
  parts.add("openid");
  parts.add("profile");
  parts.add("offline_access");
  return [...parts].join(" ");
}

export function buildBifrostTokenBody({
  grantType,
  clientId,
  clientSecret,
  code,
  redirectUri,
  codeVerifier,
  refreshToken,
}) {
  const body = {
    grant_type: grantType,
    client_id: clientId,
  };
  if (clientSecret) body.client_secret = clientSecret;
  if (grantType === "authorization_code") {
    body.code = code;
    body.redirect_uri = redirectUri;
    body.code_verifier = codeVerifier;
  }
  if (grantType === "refresh_token") {
    body.refresh_token = refreshToken;
  }
  return body;
}

export function assertBifrostAccessClaims(payload, { issuer, audience }) {
  if (!payload || typeof payload !== "object") {
    throw new Error("Invalid Bifrost access token");
  }
  if (payload.typ && payload.typ !== "access") {
    throw new Error("Token is not an access token");
  }
  if (issuer && payload.iss && trimTrailingSlashes(payload.iss) !== trimTrailingSlashes(issuer)) {
    throw new Error("Bifrost access token issuer mismatch");
  }
  const audiences = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
  if (audience && payload.aud && !audiences.includes(audience)) {
    throw new Error("Bifrost access token audience mismatch");
  }
  return payload;
}

export function buildEndSessionUrl({
  endSessionEndpoint,
  idTokenHint,
  postLogoutRedirectUri,
  clientId,
  state,
}) {
  const url = new URL(endSessionEndpoint);
  if (idTokenHint) url.searchParams.set("id_token_hint", idTokenHint);
  if (postLogoutRedirectUri) url.searchParams.set("post_logout_redirect_uri", postLogoutRedirectUri);
  if (clientId) url.searchParams.set("client_id", clientId);
  if (state) url.searchParams.set("state", state);
  return url.toString();
}
