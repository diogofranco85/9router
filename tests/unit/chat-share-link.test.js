import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  SHARE_EXPIRY_OPTIONS,
  hashShareToken,
  isShareExpired,
  publicSharePayload,
  resolveShareExpiry,
  sanitizeShareSnapshot,
} from "../../src/lib/chatShareLink.js";

describe("chat share links", () => {
  it("offers public sharing and the requested expiration windows", () => {
    expect(SHARE_EXPIRY_OPTIONS.map((item) => item.id)).toEqual([
      "1h",
      "4h",
      "2d",
      "7d",
      "15d",
      "30d",
    ]);
    expect(resolveShareExpiry("public")).toEqual({ visibility: "public", expiresAt: null });
  });

  it("computes expiration from the selected window", () => {
    const now = Date.parse("2027-01-01T00:00:00.000Z");
    const resolved = resolveShareExpiry("expiring", "4h", now);
    expect(resolved.visibility).toBe("expiring");
    expect(resolved.expiresAt.toISOString()).toBe("2027-01-01T04:00:00.000Z");
  });

  it("rejects unknown expiration windows", () => {
    expect(() => resolveShareExpiry("expiring", "3h")).toThrow(/expir/i);
  });

  it("hashes tokens instead of storing the raw value", () => {
    const token = "share-token-example";
    expect(hashShareToken(token)).toMatch(/^[a-f0-9]{64}$/);
    expect(hashShareToken(token)).toBe(hashShareToken(token));
    expect(hashShareToken(token)).not.toBe(token);
  });

  it("keeps only chat messages in the public snapshot", () => {
    const snapshot = sanitizeShareSnapshot([
      {
        id: "m1",
        role: "user",
        content: "ola",
        ownerUserId: "secret-user",
        attachments: [{ id: "a1", name: "foto.png", dataUrl: "data:image/png;base64,abc" }],
      },
      { id: "m2", role: "assistant", content: "feliz ano novo", status: "streaming" },
      { id: "m3", role: "assistant", content: "", status: "error" },
    ]);

    expect(snapshot).toEqual([
      {
        id: "m1",
        role: "user",
        content: "ola",
        attachments: [{ name: "foto.png", dataUrl: "data:image/png;base64,abc" }],
      },
    ]);
  });

  it("treats expired links as unavailable and returns messages without owner data", () => {
    expect(isShareExpired(null)).toBe(false);
    expect(isShareExpired(new Date("2026-01-01T00:00:00.000Z"), Date.parse("2027-01-01T00:00:00.000Z"))).toBe(true);
    expect(publicSharePayload({
      ownerUserId: "user-1",
      sourceSessionId: "sess-1",
      snapshot: [{ id: "m1", role: "user", content: "ola" }],
    })).toEqual({
      messages: [{ id: "m1", role: "user", content: "ola" }],
    });
  });
});

describe("chat share UI contract", () => {
  it("uses a 13px received-message font and square conversation rows", () => {
    const css = readFileSync(resolve("../src/app/globals.css"), "utf8");
    const client = readFileSync(resolve("../src/app/chat/ChatPageClient.js"), "utf8");
    expect(css).toMatch(/\.chat-claude \.chat-markdown \{\s*font-size: 13px;/);
    expect(client).toMatch(/rounded-none/);
    expect(client).toMatch(/inset-y-0 left-0 w-\[3px\] bg-primary/);
  });

  it("creates a share link instead of sharing with application users", () => {
    const modal = readFileSync(resolve("../src/app/chat/ShareMessageModal.js"), "utf8");
    expect(modal).not.toMatch(/\/api\/chat\/peers/);
    expect(modal).toMatch(/\/api\/chat\/share-link/);
    expect(modal).toMatch(/público|publico/i);
  });

  it("shows the standard public header and a Frani AI footer on shared chats", () => {
    const view = readFileSync(resolve("../src/app/share/[token]/ShareChatView.js"), "utf8");
    expect(view).toMatch(/BrandLogo/);
    expect(view).toMatch(/LanguageSwitcher/);
    expect(view).toMatch(/<header/);
    expect(view).toMatch(/<footer/);
    expect(view).toMatch(/tecnologia da Frani AI/i);
  });
});
