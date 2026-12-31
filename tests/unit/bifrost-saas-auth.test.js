import { afterEach, describe, expect, it } from "vitest";
import {
  isBifrostOnlyAuth,
  permissionsForBifrostUser,
  pickBifrostOrgSlug,
  pickBifrostRoles,
  pickBifrostTenant,
} from "../../src/lib/auth/bifrost.js";
import { buildOidcAuthorizationUrl } from "../../src/lib/auth/oidc.js";

const ENV_KEYS = ["BIFROST_ISSUER", "BIFROST_CLIENT_ID", "BIFROST_CLIENT_SECRET"];

afterEach(() => {
  for (const key of ENV_KEYS) delete process.env[key];
});

describe("Bifrost-only SaaS auth", () => {
  it("turns on when the portal client is configured in env", () => {
    process.env.BIFROST_ISSUER = "https://identity-hml.frani.com.br/org/frani-ia";
    process.env.BIFROST_CLIENT_ID = "client-1";
    process.env.BIFROST_CLIENT_SECRET = "secret-1";
    expect(isBifrostOnlyAuth({})).toBe(true);
  });

  it("turns on when the dashboard issuer is a Bifrost portal URL", () => {
    expect(isBifrostOnlyAuth({
      oidcIssuerUrl: "https://identity.frani.com.br/org/frani-ia",
    })).toBe(true);
  });

  it("stays off for password-only installs without Bifrost", () => {
    expect(isBifrostOnlyAuth({ oidcIssuerUrl: "https://auth.example.com" })).toBe(false);
  });
});

describe("Bifrost user mapping", () => {
  it("reads roles from the access token or userinfo", () => {
    expect(pickBifrostRoles({ roles: ["admin", "user"] })).toEqual(["admin", "user"]);
    expect(pickBifrostRoles({ realm_access: { roles: ["viewer"] } })).toEqual(["viewer"]);
  });

  it("uses Bifrost roles instead of the local permission flags", () => {
    expect(permissionsForBifrostUser({
      existingUser: { permDashboard: false, permChat: true, permApi: false },
      userCount: 4,
      roles: ["admin"],
    })).toEqual({ dashboard: true, chat: true, api: true });
  });

  it("does not invent dashboard access when Bifrost sent no roles or permissions", () => {
    expect(permissionsForBifrostUser({
      existingUser: null,
      userCount: 0,
      roles: [],
    })).toEqual({ dashboard: false, chat: false, api: false });
  });

  it("does not grant dashboard to a later signup that only has the user role", () => {
    expect(permissionsForBifrostUser({
      existingUser: null,
      userCount: 3,
      roles: ["user"],
    })).toEqual({ dashboard: false, chat: false, api: false });
  });

  it("reads the Bifrost tenant from the token or userinfo", () => {
    expect(pickBifrostTenant({ tenantId: "ten-1", tenant: "acme" })).toEqual({
      tenantId: "ten-1",
      tenantSlug: "acme",
    });
    expect(pickBifrostTenant({ tenantSlug: "manhattan" })).toEqual({
      tenantId: null,
      tenantSlug: "manhattan",
    });
    expect(pickBifrostTenant({ tenant: { id: "ten-2", slug: "acme-ws" } })).toEqual({
      tenantId: "ten-2",
      tenantSlug: "acme-ws",
    });
  });

  it("reads the organization slug from the Bifrost issuer", () => {
    expect(pickBifrostOrgSlug("https://identity-hml.frani.com.br/org/frani-ia")).toBe("frani-ia");
    expect(pickBifrostOrgSlug("https://auth.example.com")).toBe(null);
  });

  it("does not ask for tenant on the Bifrost authorize URL", () => {
    const url = new URL(buildOidcAuthorizationUrl({
      authorizationEndpoint: "https://identity-hml.frani.com.br/org/frani-ia/oauth/authorize",
      clientId: "client-1",
      redirectUri: "http://localhost:20127/api/auth/oidc/callback",
      scopes: "openid profile email offline_access",
      state: "state-1",
      nonce: "nonce-1",
      codeChallenge: "challenge-1",
      language: "pt-BR",
    }));
    expect(url.searchParams.get("tenant")).toBe(null);
    expect(url.searchParams.get("language")).toBe("pt-BR");
  });

  it("maps a Bifrost admin role to dashboard access", () => {
    expect(permissionsForBifrostUser({
      existingUser: null,
      userCount: 3,
      roles: ["admin"],
    })).toEqual({ dashboard: true, chat: true, api: true });
  });

  it("maps Bifrost dashboard, chat and api roles", () => {
    expect(permissionsForBifrostUser({
      roles: ["dashboard", "api"],
    })).toEqual({ dashboard: true, chat: false, api: true });
  });
});
