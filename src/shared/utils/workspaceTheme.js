export const WORKSPACE_THEMES = ["light", "dark", "system"];
export const WORKSPACE_LAYOUTS = ["enterprise", "glass"];

export function normalizeWorkspaceTheme(value) {
  return WORKSPACE_THEMES.includes(value) ? value : "system";
}

export function normalizeWorkspaceLayout(value) {
  return WORKSPACE_LAYOUTS.includes(value) ? value : "enterprise";
}

export function isWorkspaceAppearancePath(pathname = "", consoleName) {
  const path = String(pathname || "");
  if (path.startsWith("/workspace")) return true;
  return path.startsWith("/chat") && consoleName !== "dashboard";
}

export function isManagedAppearancePath(pathname = "") {
  const path = String(pathname || "");
  return path === "/login"
    || path.startsWith("/login/")
    || path === "/account"
    || path.startsWith("/account/")
    || path === "/share"
    || path.startsWith("/share/");
}

export function resolveWorkspaceTheme({ adminTheme, storedTheme, userChoseTheme } = {}) {
  if (userChoseTheme && WORKSPACE_THEMES.includes(storedTheme)) return storedTheme;
  return normalizeWorkspaceTheme(adminTheme);
}
