import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { maskShareEmail, publicShareMeta, publicShareOwner } from "../../src/lib/chatShareLink.js";

describe("public share owner", () => {
  it("masks the email before it leaves the API", () => {
    expect(maskShareEmail("antonio.franco@example.com")).toBe("a***@example.com");
    expect(maskShareEmail("ab@example.com")).toBe("a***@example.com");
    expect(maskShareEmail("")).toBe("");
    expect(maskShareEmail("not-an-email")).toBe("");
  });

  it("returns only the sharer name and masked email", () => {
    expect(publicShareOwner({
      name: "Antonio Franco",
      email: "antonio.franco@example.com",
      id: "user-1",
    })).toEqual({
      name: "Antonio Franco",
      email: "a***@example.com",
    });
    expect(publicShareOwner(null)).toEqual({ name: "", email: "" });
  });

  it("shows the sharer and view-only notice under the header", () => {
    const view = readFileSync(resolve("../src/app/share/[token]/ShareChatView.js"), "utf8");
    const route = readFileSync(resolve("../src/app/api/share/[token]/route.js"), "utf8");
    expect(route).toMatch(/sharedBy/);
    expect(route).not.toMatch(/ownerUserId/);
    expect(view).toMatch(/sharedBy/);
    expect(view).toMatch(/somente visualização|somente para visualização/i);
  });

  it("exposes share and expiration dates without owner ids", () => {
    expect(publicShareMeta({
      createdAt: new Date("2027-01-01T21:46:00.000Z"),
      expiresAt: new Date("2027-01-02T21:46:00.000Z"),
      ownerUserId: "secret",
    })).toEqual({
      createdAt: "2027-01-01T21:46:00.000Z",
      expiresAt: "2027-01-02T21:46:00.000Z",
    });
    expect(publicShareMeta({ createdAt: "2027-01-01T21:46:00.000Z", expiresAt: null })).toEqual({
      createdAt: "2027-01-01T21:46:00.000Z",
      expiresAt: null,
    });
  });

  it("shows the share date and expiration on the public page", () => {
    const view = readFileSync(resolve("../src/app/share/[token]/ShareChatView.js"), "utf8");
    const route = readFileSync(resolve("../src/app/api/share/[token]/route.js"), "utf8");
    expect(route).toMatch(/createdAt/);
    expect(route).toMatch(/expiresAt/);
    expect(view).toMatch(/createdAt/);
    expect(view).toMatch(/expiresAt/);
    expect(view).toMatch(/Expira|expira/);
  });
});
