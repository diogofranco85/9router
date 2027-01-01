import { describe, expect, it } from "vitest";
import { pickOidcAvatarUrl, pickOidcDisplayName } from "../../src/lib/auth/oidcProfile.js";
import { withBifrostScopes } from "../../src/lib/auth/bifrost.js";

describe("Bifrost profile claims", () => {
  it("prefers the Bifrost name over username or email", () => {
    expect(pickOidcDisplayName({
      name: "Ana Souza",
      preferred_username: "ana",
      email: "ana@example.com",
    })).toBe("Ana Souza");
  });

  it("falls back when Bifrost did not send a name", () => {
    expect(pickOidcDisplayName({
      preferred_username: "ana",
      email: "ana@example.com",
    })).toBe("ana");
  });

  it("reads the avatar from picture or avatarUrl", () => {
    expect(pickOidcAvatarUrl({
      picture: "https://cdn.example.com/avatars/ana.png",
    })).toBe("https://cdn.example.com/avatars/ana.png");
    expect(pickOidcAvatarUrl({
      avatarUrl: "https://identity.frani.com.br/files/ana.webp",
    })).toBe("https://identity.frani.com.br/files/ana.webp");
  });

  it("rejects unsafe avatar URLs", () => {
    expect(pickOidcAvatarUrl({ picture: "http://cdn.example.com/ana.png" })).toBeNull();
    expect(pickOidcAvatarUrl({ picture: "javascript:alert(1)" })).toBeNull();
    expect(pickOidcAvatarUrl({ picture: "https://user:pass@cdn.example.com/ana.png" })).toBeNull();
    expect(pickOidcAvatarUrl({})).toBeNull();
  });

  it("keeps the profile scope so Bifrost can return name and picture", () => {
    expect(withBifrostScopes("openid email offline_access", "https://identity.frani.com.br/org/frani"))
      .toMatch(/\bprofile\b/);
  });
});
