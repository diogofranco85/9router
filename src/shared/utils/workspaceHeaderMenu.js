export function workspaceHeaderMenu(accountHref = "/workspace/account") {
  return [
    { id: "account", href: accountHref, label: "Account" },
    { id: "theme", label: "Theme", options: ["light", "dark", "system"] },
    { id: "logout", label: "Logout" },
  ];
}
