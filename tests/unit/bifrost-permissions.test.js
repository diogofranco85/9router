import { describe, expect, it } from "vitest";
import {
  destinationForBifrostPermissions,
  permissionsForBifrostUser,
  pickBifrostPermissions,
} from "../../src/lib/auth/bifrost.js";

describe("Bifrost permissions", () => {
  it("maps Bifrost resource permissions onto dashboard, chat and API", () => {
    expect(permissionsForBifrostUser({
      profile: {
        roles: ["user"],
        permissions: ["dashboard:read", "chat:use", "api:manage"],
      },
    })).toEqual({ dashboard: true, chat: true, api: true });
  });

  it("lets resource:manage cover the other actions of that resource", () => {
    expect(permissionsForBifrostUser({
      profile: { permissions: ["dashboard:manage"] },
    })).toEqual({ dashboard: true, chat: false, api: false });
  });

  it("grants every 9Router permission to a Bifrost admin role", () => {
    expect(permissionsForBifrostUser({
      profile: { roles: ["admin"], permissions: [] },
    })).toEqual({ dashboard: true, chat: true, api: true });
  });

  it("denies dashboard, chat and API when Bifrost sent no matching permission or role", () => {
    expect(permissionsForBifrostUser({
      profile: { roles: ["user"], permissions: [] },
    })).toEqual({ dashboard: false, chat: false, api: false });
  });

  it("does not keep stale local permissions when Bifrost is the source of truth", () => {
    expect(permissionsForBifrostUser({
      existingUser: { permDashboard: true, permChat: true, permApi: true },
      profile: { roles: ["user"], permissions: ["chat:use"] },
    })).toEqual({ dashboard: false, chat: true, api: false });
  });

  it("reads Bifrost permissions from the access token claims", () => {
    expect(pickBifrostPermissions({
      permissions: ["dashboard:read", "chat:use", 12, null],
    })).toEqual(["dashboard:read", "chat:use"]);
  });

  it("sends a signed-in user without dashboard or chat to Accounts", () => {
    expect(destinationForBifrostPermissions({ dashboard: false, chat: false, api: false })).toBe("/account");
    expect(destinationForBifrostPermissions({ dashboard: false, chat: true, api: false })).toBe("/chat");
    expect(destinationForBifrostPermissions({ dashboard: true, chat: false, api: false })).toBe("/workspace");
    expect(destinationForBifrostPermissions({ admin: true, dashboard: true, chat: false, api: false })).toBe("/dashboard");
  });
});
