export const APP_SHELL_STORAGE_KEY = "app.shell";

export function appConsoleFromStatus(status = {}) {
  if (status?.isAdmin === true || status?.isLegacyAdmin === true) return "dashboard";
  if (status?.permissions?.dashboard === true) return "workspace";
  if (status?.permissions?.chat === true) return "chat";
  return "dashboard";
}

export function appBaseFromPath(pathname = "", consoleName) {
  const path = String(pathname || "");
  if (path.startsWith("/workspace")) return "/workspace";
  if (path.startsWith("/chat")) {
    if (consoleName === "dashboard") return "/dashboard";
    if (consoleName === "chat") return "/chat";
    return "/workspace";
  }
  return "/dashboard";
}

export function rewriteDashboardHref(pathname, href, consoleName) {
  const base = appBaseFromPath(pathname, consoleName);
  if (base === "/chat") return String(href || "");
  return String(href || "").replace(/^\/dashboard/, base);
}

export function accountPathForAccess({ canWorkspace = false, isAdmin = false } = {}) {
  if (isAdmin) return "/dashboard/account";
  if (canWorkspace) return "/workspace/account";
  return "/account";
}
