import { describe, expect, it } from "vitest";
import {
  isManagedAppearancePath,
  resolveWorkspaceTheme,
} from "../../src/shared/utils/workspaceTheme.js";
import { workspaceHeaderMenu } from "../../src/shared/utils/workspaceHeaderMenu.js";

describe("Workspace header menu", () => {
  it("keeps login and fallback account pages on the admin theme", () => {
    expect(isManagedAppearancePath("/login")).toBe(true);
    expect(isManagedAppearancePath("/account")).toBe(true);
    expect(isManagedAppearancePath("/workspace/usage")).toBe(false);
    expect(isManagedAppearancePath("/dashboard")).toBe(false);
  });

  it("uses the user theme after they pick one in the workspace", () => {
    expect(resolveWorkspaceTheme({
      adminTheme: "light",
      storedTheme: "dark",
      userChoseTheme: false,
    })).toBe("light");
    expect(resolveWorkspaceTheme({
      adminTheme: "light",
      storedTheme: "dark",
      userChoseTheme: true,
    })).toBe("dark");
    expect(resolveWorkspaceTheme({
      adminTheme: "dark",
      storedTheme: "neon",
      userChoseTheme: true,
    })).toBe("dark");
  });

  it("opens account, theme and logout from the workspace avatar menu", () => {
    expect(workspaceHeaderMenu()).toEqual([
      { id: "account", href: "/workspace/account", label: "Account" },
      { id: "theme", label: "Theme", options: ["light", "dark", "system"] },
      { id: "logout", label: "Logout" },
    ]);
  });
});
