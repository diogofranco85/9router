import { describe, expect, it } from "vitest";
import {
  destinationForBifrostPermissions,
  isBifrostAdminRole,
} from "../../src/lib/auth/bifrost.js";
import { appBaseFromPath, rewriteDashboardHref } from "../../src/shared/utils/appPaths.js";
import { canOpenAdminDashboard, canOpenWorkspace } from "../../src/lib/auth/adminAccess.js";

describe("SaaS admin and workspace routing", () => {
  it("treats Bifrost admin, owner and administrador as operators", () => {
    expect(isBifrostAdminRole(["admin"])).toBe(true);
    expect(isBifrostAdminRole(["owner"])).toBe(true);
    expect(isBifrostAdminRole(["administrador"])).toBe(true);
    expect(isBifrostAdminRole(["user", "dashboard"])).toBe(false);
  });

  it("sends an admin to the operator dashboard and a customer to the workspace", () => {
    expect(destinationForBifrostPermissions({ admin: true, dashboard: true, chat: true })).toBe("/dashboard");
    expect(destinationForBifrostPermissions({ admin: false, dashboard: true, chat: true })).toBe("/workspace");
    expect(destinationForBifrostPermissions({ admin: false, dashboard: false, chat: true })).toBe("/chat");
    expect(destinationForBifrostPermissions({ admin: false, dashboard: false, chat: false })).toBe("/account");
  });

  it("lets only admins open /dashboard and lets tenant users open /workspace", () => {
    expect(canOpenAdminDashboard({ isAdmin: true })).toBe(true);
    expect(canOpenAdminDashboard({ isAdmin: false, permissions: { dashboard: true } })).toBe(false);
    expect(canOpenWorkspace({ userId: "u1", tenantId: "t1", isAdmin: false })).toBe(true);
    expect(canOpenWorkspace({ userId: "u1", tenantId: "t1", isAdmin: true })).toBe(true);
    expect(canOpenWorkspace({ userId: null, tenantId: null, isLegacyAdmin: true })).toBe(true);
  });

  it("rewrites dashboard links to the current app base", () => {
    expect(appBaseFromPath("/workspace/providers")).toBe("/workspace");
    expect(appBaseFromPath("/dashboard/providers")).toBe("/dashboard");
    expect(rewriteDashboardHref("/workspace/usage", "/dashboard/providers")).toBe("/workspace/providers");
    expect(rewriteDashboardHref("/dashboard/usage", "/dashboard/providers")).toBe("/dashboard/providers");
  });

  it("keeps /chat inside the same console shell as the signed-in user", () => {
    expect(appBaseFromPath("/chat", "workspace")).toBe("/workspace");
    expect(appBaseFromPath("/chat", "dashboard")).toBe("/dashboard");
    expect(appBaseFromPath("/chat", "chat")).toBe("/chat");
    expect(rewriteDashboardHref("/chat", "/dashboard/providers", "workspace")).toBe("/workspace/providers");
    expect(rewriteDashboardHref("/chat", "/dashboard/providers", "dashboard")).toBe("/dashboard/providers");
  });
});
