export function listedKeyMask(key) {
  if (!key) return "••••";
  if (key.masked) return key.masked;
  if (key.keyPrefix) return key.keyPrefix;
  return "••••";
}

export async function revealListedApiKey(id) {
  if (!id) return null;
  const res = await fetch(`/api/keys/${encodeURIComponent(id)}?reveal=1`, { cache: "no-store" });
  if (!res.ok) return null;
  const data = await res.json();
  return typeof data?.key?.key === "string" ? data.key.key : null;
}
