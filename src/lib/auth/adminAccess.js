export function canOpenAdminDashboard(session = {}) {
  return session?.isLegacyAdmin === true || session?.isAdmin === true;
}

export function canOpenWorkspace(session = {}) {
  if (session?.isLegacyAdmin === true || session?.isAdmin === true) return true;
  return !!(session?.userId && (session?.tenantId || session?.permissions?.dashboard === true));
}
