import { describe, expect, it } from "vitest";
import {
  isManagedAppearancePath,
  isWorkspaceAppearancePath,
  normalizeWorkspaceLayout,
  normalizeWorkspaceTheme,
} from "../../src/shared/utils/workspaceTheme.js";
import { mergeWithDefaults } from "../../src/lib/db/repos/settingsRepo.js";

describe("Workspace theme defaults", () => {
  it("keeps only supported theme and layout values", () => {
    expect(normalizeWorkspaceTheme("dark")).toBe("dark");
    expect(normalizeWorkspaceTheme("neon")).toBe("system");
    expect(normalizeWorkspaceLayout("glass")).toBe("glass");
    expect(normalizeWorkspaceLayout("custom")).toBe("enterprise");
  });

  it("locks appearance on login and fallback account pages", () => {
    expect(isManagedAppearancePath("/workspace/usage")).toBe(false);
    expect(isManagedAppearancePath("/login")).toBe(true);
    expect(isManagedAppearancePath("/account")).toBe(true);
    expect(isManagedAppearancePath("/dashboard")).toBe(false);
  });

  it("uses the workspace appearance on public share pages", () => {
    expect(isManagedAppearancePath("/share/abc123")).toBe(true);
    expect(isWorkspaceAppearancePath("/share/abc123")).toBe(false);
  });

  it("uses workspace appearance on /chat for workspace users", () => {
    expect(isWorkspaceAppearancePath("/workspace/usage")).toBe(true);
    expect(isWorkspaceAppearancePath("/chat", "workspace")).toBe(true);
    expect(isWorkspaceAppearancePath("/chat", "dashboard")).toBe(false);
    expect(isWorkspaceAppearancePath("/dashboard")).toBe(false);
  });

  it("fills workspace appearance defaults for existing settings", () => {
    const merged = mergeWithDefaults({ authMode: "password" });
    expect(merged.workspaceTheme).toBe("system");
    expect(merged.workspaceLayout).toBe("enterprise");
  });
});
