import { afterEach, describe, expect, it } from "vitest";
import {
  assertBifrostAccessClaims,
  buildBifrostTokenBody,
  buildEndSessionUrl,
  isBifrostIssuer,
  isSafeBifrostLogoutUrl,
  readBifrostEnvConfig,
  withBifrostScopes,
} from "../../src/lib/auth/bifrost.js";

const BIFROST_ENV_KEYS = [
  "BIFROST_ISSUER",
  "BIFROST_CLIENT_ID",
  "BIFROST_CLIENT_SECRET",
  "BIFROST_REDIRECT_URI",
  "BIFROST_SCOPES",
  "BIFROST_LOGIN_LABEL",
];

afterEach(() => {
  for (const key of BIFROST_ENV_KEYS) delete process.env[key];
});

describe("Bifrost issuer detection", () => {
  it("accepts portal issuers with an org slug", () => {
    expect(isBifrostIssuer("https://accounts.frani.com.br/org/frani")).toBe(true);
    expect(isBifrostIssuer("https://identity-hml.frani.com.br/org/acme/")).toBe(true);
    expect(isBifrostIssuer("https://identity.frani.com.br/org/frani")).toBe(true);
  });

  it("rejects unrelated OIDC issuers", () => {
    expect(isBifrostIssuer("https://auth.example.com/application/o/9router/")).toBe(false);
    expect(isBifrostIssuer("https://accounts.frani.com.br/")).toBe(false);
    expect(isBifrostIssuer("http://identity.frani.com.br/org/frani")).toBe(false);
  });
});

describe("Bifrost logout URL allowlist", () => {
  it("accepts portal end_session URLs and the local login path", () => {
    expect(isSafeBifrostLogoutUrl("/login")).toBe(true);
    expect(isSafeBifrostLogoutUrl("https://identity.frani.com.br/org/frani/oauth/end_session?client_id=1")).toBe(true);
  });

  it("rejects open redirects", () => {
    expect(isSafeBifrostLogoutUrl("https://evil.example/phish")).toBe(false);
    expect(isSafeBifrostLogoutUrl("https://identity.frani.com.br/org/frani/oauth/authorize")).toBe(false);
  });
});

describe("Bifrost env config", () => {
  it("loads confidential client settings only for a portal issuer", () => {
    process.env.BIFROST_ISSUER = "https://identity-hml.frani.com.br/org/acme";
    process.env.BIFROST_CLIENT_ID = "client-1";
    process.env.BIFROST_CLIENT_SECRET = "secret-1";
    expect(readBifrostEnvConfig()).toMatchObject({
      issuerUrl: "https://identity-hml.frani.com.br/org/acme",
      clientId: "client-1",
      loginLabel: "Entrar com Bifrost",
    });
  });

  it("ignores env credentials for a non-portal issuer", () => {
    process.env.BIFROST_ISSUER = "https://auth.example.com/realms/app";
    process.env.BIFROST_CLIENT_ID = "client-1";
    process.env.BIFROST_CLIENT_SECRET = "secret-1";
    expect(readBifrostEnvConfig()).toBeNull();
  });
});

describe("Bifrost token contract", () => {
  it("builds a JSON authorization_code body with PKCE", () => {
    expect(buildBifrostTokenBody({
      grantType: "authorization_code",
      clientId: "client-1",
      clientSecret: "secret-1",
      code: "code-1",
      redirectUri: "https://app.example.com/api/auth/oidc/callback",
      codeVerifier: "verifier-1",
    })).toEqual({
      grant_type: "authorization_code",
      client_id: "client-1",
      client_secret: "secret-1",
      code: "code-1",
      redirect_uri: "https://app.example.com/api/auth/oidc/callback",
      code_verifier: "verifier-1",
    });
  });

  it("adds offline_access for Bifrost scopes", () => {
    expect(withBifrostScopes("openid profile email", "https://accounts.frani.com.br/org/frani"))
      .toContain("offline_access");
    expect(withBifrostScopes("openid profile email", "https://auth.example.com"))
      .toBe("openid profile email");
  });
});

describe("Bifrost access token claims", () => {
  it("rejects id_token payloads used as API bearers", () => {
    expect(() => assertBifrostAccessClaims(
      { typ: "id", iss: "https://accounts.frani.com.br/org/frani", aud: "client-1" },
      { issuer: "https://accounts.frani.com.br/org/frani", audience: "client-1" },
    )).toThrow(/not an access token/);
  });

  it("accepts RS256 access claims for the configured client", () => {
    expect(assertBifrostAccessClaims(
      { typ: "access", iss: "https://accounts.frani.com.br/org/frani", aud: "client-1", sub: "user-1" },
      { issuer: "https://accounts.frani.com.br/org/frani", audience: "client-1" },
    ).sub).toBe("user-1");
  });
});

describe("Bifrost logout URL", () => {
  it("builds RP-initiated logout on the portal issuer", () => {
    const url = new URL(buildEndSessionUrl({
      endSessionEndpoint: "https://accounts.frani.com.br/org/frani/oauth/end_session",
      idTokenHint: "id-token",
      postLogoutRedirectUri: "https://app.example.com/login",
      clientId: "client-1",
    }));
    expect(url.origin + url.pathname).toBe("https://accounts.frani.com.br/org/frani/oauth/end_session");
    expect(url.searchParams.get("id_token_hint")).toBe("id-token");
    expect(url.searchParams.get("post_logout_redirect_uri")).toBe("https://app.example.com/login");
    expect(url.searchParams.get("client_id")).toBe("client-1");
  });
});
