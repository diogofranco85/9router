import { createHmac } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  applyBifrostWebhookEvent,
  normalizeBifrostWebhookEvent,
  verifyBifrostWebhookSignature,
} from "../../src/lib/auth/bifrostWebhook.js";

const SECRET = "webhook-secret-1";

function sign(rawBody, secret = SECRET) {
  return `sha256=${createHmac("sha256", secret).update(rawBody).digest("hex")}`;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("Bifrost webhook signature", () => {
  it("accepts HMAC-SHA256 of the raw body", () => {
    const rawBody = '{"id":"evt-1","event":"user.blocked"}';
    expect(verifyBifrostWebhookSignature({
      rawBody,
      signatureHeader: sign(rawBody),
      secret: SECRET,
    })).toBe(true);
  });

  it("rejects a tampered body or missing secret", () => {
    const rawBody = '{"id":"evt-1","event":"user.blocked"}';
    expect(verifyBifrostWebhookSignature({
      rawBody: '{"id":"evt-1","event":"user.unblocked"}',
      signatureHeader: sign(rawBody),
      secret: SECRET,
    })).toBe(false);
    expect(verifyBifrostWebhookSignature({
      rawBody,
      signatureHeader: sign(rawBody),
      secret: "",
    })).toBe(false);
  });
});

describe("Bifrost webhook events", () => {
  it("normalizes the Portuguese admin labels and dotted event names", () => {
    expect(normalizeBifrostWebhookEvent("user.blocked")).toBe("user.blocked");
    expect(normalizeBifrostWebhookEvent("USER_CREATED")).toBe("user.created");
    expect(normalizeBifrostWebhookEvent("role.assigned")).toBe("role.assigned");
    expect(normalizeBifrostWebhookEvent("login.failed")).toBe("login.failed");
  });

  it("blocks the local user matched by Bifrost user id", async () => {
    const updateUser = vi.fn(async (_id, data) => ({ id: "local-1", ...data }));
    const result = await applyBifrostWebhookEvent({
      payload: {
        id: "evt-1",
        event: "user.blocked",
        data: { userId: "bifrost-user-1" },
      },
      deps: {
        getUserByBifrostUserId: async (id) => (id === "bifrost-user-1" ? { id: "local-1", isBlocked: false } : null),
        updateUser,
        rememberBlockedBifrostUser: vi.fn(),
        forgetBlockedBifrostUser: vi.fn(),
      },
    });

    expect(result.action).toBe("blocked");
    expect(updateUser).toHaveBeenCalledWith("local-1", { isBlocked: true });
  });

  it("unblocks the local user and syncs roles from the webhook", async () => {
    const updateUser = vi.fn(async (_id, data) => ({ id: "local-1", ...data }));
    await applyBifrostWebhookEvent({
      payload: { id: "evt-2", event: "user.unblocked", data: { userId: "bifrost-user-1" } },
      deps: {
        getUserByBifrostUserId: async () => ({ id: "local-1", isBlocked: true }),
        updateUser,
        rememberBlockedBifrostUser: vi.fn(),
        forgetBlockedBifrostUser: vi.fn(),
      },
    });
    expect(updateUser).toHaveBeenCalledWith("local-1", { isBlocked: false });

    updateUser.mockClear();
    const roleResult = await applyBifrostWebhookEvent({
      payload: {
        id: "evt-3",
        event: "role.assigned",
        data: { userId: "bifrost-user-1", roles: ["dashboard", "chat"] },
      },
      deps: {
        getUserByBifrostUserId: async () => ({ id: "local-1", isBlocked: false }),
        updateUser,
        rememberBlockedBifrostUser: vi.fn(),
        forgetBlockedBifrostUser: vi.fn(),
      },
    });
    expect(roleResult.action).toBe("roles");
    expect(updateUser).toHaveBeenCalledWith("local-1", {
      permDashboard: true,
      permChat: true,
      permApi: false,
      bifrostRoles: ["dashboard", "chat"],
    });
  });

  it("defers a block until first login when the local user does not exist yet", async () => {
    const rememberBlockedBifrostUser = vi.fn();
    const result = await applyBifrostWebhookEvent({
      payload: { id: "evt-4", event: "user.inactivated", data: { userId: "bifrost-user-9" } },
      deps: {
        getUserByBifrostUserId: async () => null,
        updateUser: vi.fn(),
        rememberBlockedBifrostUser,
        forgetBlockedBifrostUser: vi.fn(),
      },
    });
    expect(result.action).toBe("blocked_pending");
    expect(rememberBlockedBifrostUser).toHaveBeenCalledWith("bifrost-user-9");
  });
});
