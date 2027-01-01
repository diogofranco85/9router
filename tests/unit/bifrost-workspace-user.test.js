import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  countUsers: vi.fn(),
  createUser: vi.fn(),
  getUserByEmail: vi.fn(),
  getUsers: vi.fn(),
  updateUser: vi.fn(),
  isBifrostUserBlocked: vi.fn(),
}));

vi.mock("@/lib/localDb", () => ({
  countUsers: mocks.countUsers,
  createUser: mocks.createUser,
  getUserByEmail: mocks.getUserByEmail,
  getUsers: mocks.getUsers,
  updateUser: mocks.updateUser,
}));

vi.mock("../../src/lib/auth/bifrostWebhook.js", () => ({
  isBifrostUserBlocked: mocks.isBifrostUserBlocked,
}));

const { ensureBifrostLocalUser } = await import("../../src/lib/auth/bifrostUsers.js");
const { isGeneratedWorkspaceTenant } = await import("../../src/lib/auth/workspaceTenant.js");

describe("Bifrost workspace user", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.isBifrostUserBlocked.mockResolvedValue(false);
    mocks.countUsers.mockResolvedValue(2);
    mocks.getUserByEmail.mockResolvedValue(null);
    mocks.createUser.mockImplementation(async (data) => ({
      user: { id: "user-new", isBlocked: false, ...data },
    }));
    mocks.getUsers.mockResolvedValue([{ id: "other-owner" }]);
    mocks.updateUser.mockImplementation(async (id, data) => ({ id, ...data }));
  });

  it("creates a later signup with Bifrost permissions and a generated tenant", async () => {
    const result = await ensureBifrostLocalUser({
      email: "cliente@example.com",
      name: "Cliente",
      profile: {
        sub: "bifrost-2",
        tenantId: "ten-shared",
        tenant: "acme",
        roles: ["user"],
        permissions: ["dashboard:read", "chat:use", "api:use"],
      },
    });

    expect(mocks.createUser).toHaveBeenCalledTimes(1);
    const created = mocks.createUser.mock.calls[0][0];
    expect(created.permDashboard).toBe(true);
    expect(created.permChat).toBe(true);
    expect(created.permApi).toBe(true);
    expect(created.bifrostRoles).toEqual(["user"]);
    expect(created.tenantId).not.toBe("ten-shared");
    expect(created.tenantSlug).not.toBe("acme");
    expect(isGeneratedWorkspaceTenant(created)).toBe(true);
    expect(result.user.tenantId).toBe(created.tenantId);
  });

  it("replaces a shared Bifrost tenant with a generated workspace on next login", async () => {
    mocks.getUserByEmail.mockResolvedValue({
      id: "user-1",
      email: "cliente@example.com",
      name: "Cliente",
      isBlocked: false,
      permDashboard: false,
      permChat: true,
      permApi: true,
      tenantId: "ten-shared",
      tenantSlug: "acme",
      bifrostUserId: "bifrost-2",
    });
    mocks.updateUser.mockImplementation(async (id, data) => ({
      id,
      email: "cliente@example.com",
      isBlocked: false,
      ...data,
    }));

    const result = await ensureBifrostLocalUser({
      email: "cliente@example.com",
      name: "Cliente",
      profile: {
        sub: "bifrost-2",
        tenantId: "ten-shared",
        tenant: "acme",
        roles: ["user"],
        permissions: ["chat:use"],
      },
    });

    expect(mocks.updateUser).toHaveBeenCalled();
    const patch = mocks.updateUser.mock.calls[0][1];
    expect(isGeneratedWorkspaceTenant(patch)).toBe(true);
    expect(patch.permDashboard).toBe(false);
    expect(patch.permChat).toBe(true);
    expect(result.permissions.dashboard).toBe(false);
    expect(result.permissions.chat).toBe(true);
  });
});
