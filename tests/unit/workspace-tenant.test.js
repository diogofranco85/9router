import { describe, expect, it } from "vitest";
import {
  generateWorkspaceTenant,
  getCurrentWorkspace,
  isGeneratedWorkspaceTenant,
  resourceBelongsToWorkspace,
  runWithWorkspace,
} from "../../src/lib/auth/workspaceTenant.js";

describe("workspace tenant", () => {
  it("generates a unique random tenant for each user", () => {
    const first = generateWorkspaceTenant();
    const second = generateWorkspaceTenant();

    expect(first.tenantId).toMatch(/^[0-9a-f-]{36}$/i);
    expect(first.tenantSlug).toMatch(/^u[0-9a-f]{10}$/);
    expect(second.tenantId).not.toBe(first.tenantId);
    expect(second.tenantSlug).not.toBe(first.tenantSlug);
    expect(isGeneratedWorkspaceTenant(first)).toBe(true);
  });

  it("does not treat a Bifrost tenant as a generated workspace", () => {
    expect(isGeneratedWorkspaceTenant({ tenantId: "ten-1", tenantSlug: "acme" })).toBe(false);
    expect(isGeneratedWorkspaceTenant({ tenantId: null, tenantSlug: null })).toBe(false);
  });

  it("keeps a resource inside the owning workspace only", () => {
    const workspace = { tenantId: "tenant-a", userId: "user-a" };
    expect(resourceBelongsToWorkspace({ tenantId: "tenant-a" }, workspace)).toBe(true);
    expect(resourceBelongsToWorkspace({ tenantId: "tenant-b" }, workspace)).toBe(false);
    expect(resourceBelongsToWorkspace({ tenantId: null }, workspace)).toBe(false);
    expect(resourceBelongsToWorkspace({ tenantId: "tenant-b" }, null)).toBe(true);
  });

  it("keeps the workspace across awaits in the same request", async () => {
    await runWithWorkspace({ tenantId: "tenant-a", userId: "user-a" }, async () => {
      await Promise.resolve();
      expect(getCurrentWorkspace()).toEqual({ tenantId: "tenant-a", userId: "user-a" });
    });
    expect(getCurrentWorkspace()).toBe(null);
  });
});
