import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getApiKeys: vi.fn(),
  createApiKey: vi.fn(),
  getAccessSession: vi.fn(),
  handleChat: vi.fn(),
  initTranslators: vi.fn(),
  getConsistentMachineId: vi.fn(),
}));

vi.mock("@/lib/localDb", () => ({
  getApiKeys: mocks.getApiKeys,
  createApiKey: mocks.createApiKey,
}));

vi.mock("@/lib/auth/accessControl", () => ({
  getAccessSession: mocks.getAccessSession,
  hasPerm: (session, perm) => session?.permissions?.[perm] === true,
  PERMS: { dashboard: "dashboard", chat: "chat", api: "api" },
}));

vi.mock("@/sse/handlers/chat.js", () => ({
  handleChat: mocks.handleChat,
}));

vi.mock("open-sse/translator/index.js", () => ({
  initTranslators: mocks.initTranslators,
}));

vi.mock("@/shared/utils/machineId", () => ({
  getConsistentMachineId: mocks.getConsistentMachineId,
}));

describe("API keys are created by the user", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getApiKeys.mockResolvedValue([]);
    mocks.getConsistentMachineId.mockResolvedValue("machine-1");
    mocks.createApiKey.mockResolvedValue({ key: "sk-auto" });
    mocks.handleChat.mockResolvedValue(new Response("{}", { status: 200 }));
    mocks.initTranslators.mockResolvedValue(undefined);
  });

  it("does not auto-create a chat key when the user has none", async () => {
    mocks.getAccessSession.mockResolvedValue({
      userId: "user-1",
      permissions: { chat: true, api: true, dashboard: true },
    });

    const { POST } = await import("@/app/api/chat/completions/route.js");
    const response = await POST(new Request("http://localhost/api/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model: "openai/gpt-4.1", messages: [{ role: "user", content: "oi" }] }),
    }));
    const body = await response.json();

    expect(mocks.createApiKey).not.toHaveBeenCalled();
    expect(mocks.handleChat).not.toHaveBeenCalled();
    expect(response.status).toBe(400);
    expect(body.error).toMatch(/API key/i);
  });

  it("does not auto-create a default key when the keys page loads empty", () => {
    const source = readFileSync(
      resolve(process.cwd(), "../src/app/(dashboard)/dashboard/endpoint/EndpointPageClient.js"),
      "utf8",
    );
    expect(source).not.toMatch(/Default Key/);
    expect(source).not.toMatch(/Auto-provision a default key/);
  });
});
