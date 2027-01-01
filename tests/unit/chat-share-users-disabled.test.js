import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getAccessSession: vi.fn(),
  shareChatMessage: vi.fn(),
  getUsers: vi.fn(),
}));

vi.mock("@/lib/localDb", () => ({
  getChatSharesForUser: vi.fn(),
  shareChatMessage: mocks.shareChatMessage,
  getUsers: mocks.getUsers,
}));

vi.mock("@/lib/auth/accessControl", () => ({
  getAccessSession: mocks.getAccessSession,
  hasPerm: (session, perm) => session?.permissions?.[perm] === true,
  PERMS: { chat: "chat" },
}));

describe("application-user chat sharing is disabled", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getAccessSession.mockResolvedValue({
      authenticated: true,
      userId: "user-1",
      permissions: { chat: true },
    });
  });

  it("rejects sharing a chat with another application user", async () => {
    const { POST } = await import("@/app/api/chat/share/route.js");
    const response = await POST(new Request("http://localhost/api/chat/share", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ toUserId: "user-2", sourceSessionId: "s1", messageId: "m1" }),
    }));
    expect(response.status).toBe(410);
    expect(mocks.shareChatMessage).not.toHaveBeenCalled();
  });

  it("does not list application users for chat sharing", async () => {
    const { GET } = await import("@/app/api/chat/peers/route.js");
    const response = await GET();
    expect(response.status).toBe(410);
    expect(mocks.getUsers).not.toHaveBeenCalled();
  });
});
