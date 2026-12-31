import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  json: vi.fn((body, init) => ({
    status: init?.status || 200,
    body,
    headers: init?.headers,
  })),
  cookies: vi.fn(),
  cookieStore: {
    get: vi.fn(),
    delete: vi.fn(),
  },
  clearDashboardAuthCookie: vi.fn(),
  fetchOidcDiscovery: vi.fn(),
  getOidcRuntimeConfig: vi.fn(),
  revokeOidcToken: vi.fn(),
}));

vi.mock("next/server", () => ({
  NextResponse: { json: mocks.json },
}));

vi.mock("next/headers", () => ({
  cookies: mocks.cookies,
}));

vi.mock("@/lib/auth/dashboardSession", () => ({
  clearDashboardAuthCookie: mocks.clearDashboardAuthCookie,
}));

vi.mock("@/lib/auth/oidc", () => ({
  BIFROST_COOKIE_NAMES: {
    idToken: "oidc_id_token",
    refreshToken: "oidc_refresh_token",
    tenant: "oidc_tenant",
  },
  fetchOidcDiscovery: mocks.fetchOidcDiscovery,
  getOidcRuntimeConfig: mocks.getOidcRuntimeConfig,
  getPublicOrigin: () => "http://localhost:20127",
  isBifrostIssuer: () => true,
  revokeOidcToken: mocks.revokeOidcToken,
}));

vi.mock("@/lib/auth/bifrost", () => ({
  buildEndSessionUrl: vi.fn(() => "https://identity-hml.frani.com.br/org/frani-ia/oauth/end_session"),
}));

const { POST } = await import("../../src/app/api/auth/logout/route.js");

describe("POST /api/auth/logout", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.cookies.mockResolvedValue(mocks.cookieStore);
    mocks.cookieStore.get.mockImplementation((name) => {
      if (name === "oidc_id_token") return { value: "id-token" };
      if (name === "oidc_refresh_token") return { value: "refresh-token" };
      if (name === "auth_token") return { value: "session-token" };
      return undefined;
    });
    mocks.clearDashboardAuthCookie.mockResolvedValue(undefined);
    mocks.getOidcRuntimeConfig.mockResolvedValue({
      issuerUrl: "https://identity-hml.frani.com.br/org/frani-ia",
      clientId: "client-1",
      clientSecret: "secret-1",
    });
    mocks.fetchOidcDiscovery.mockResolvedValue({
      revocation_endpoint: "https://identity-hml.frani.com.br/org/frani-ia/oauth/revoke",
      end_session_endpoint: "https://identity-hml.frani.com.br/org/frani-ia/oauth/end_session",
    });
  });

  it("clears local OIDC token cookies and keeps Bifrost SSO active", async () => {
    const response = await POST({ headers: { get: () => null } });

    expect(mocks.cookieStore.delete).toHaveBeenCalledWith("oidc_id_token");
    expect(mocks.cookieStore.delete).toHaveBeenCalledWith("oidc_refresh_token");
    expect(mocks.revokeOidcToken).not.toHaveBeenCalled();
    expect(mocks.fetchOidcDiscovery).not.toHaveBeenCalled();
    expect(response.body.logoutUrl).toBe("/login");
    expect(String(response.body.logoutUrl)).not.toContain("end_session");
  });
});
