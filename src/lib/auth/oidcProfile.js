export function pickOidcDisplayName(payload = {}) {
  return payload.name || payload.given_name || payload.preferred_username || payload.email || payload.sub || "OIDC user";
}

export function pickOidcEmail(payload = {}) {
  return payload.email || "";
}

export function pickOidcAvatarUrl(payload = {}) {
  const raw = payload.picture || payload.avatarUrl || payload.avatar_url || "";
  try {
    const url = new URL(String(raw).trim());
    if (url.protocol !== "https:") return null;
    if (url.username || url.password) return null;
    return url.toString();
  } catch {
    return null;
  }
}
