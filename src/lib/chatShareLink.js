import { createHash, randomBytes } from "node:crypto";

export const SHARE_EXPIRY_OPTIONS = [
  { id: "1h", label: "1 hora", ms: 60 * 60 * 1000 },
  { id: "4h", label: "4 horas", ms: 4 * 60 * 60 * 1000 },
  { id: "2d", label: "2 dias", ms: 2 * 24 * 60 * 60 * 1000 },
  { id: "7d", label: "7 dias", ms: 7 * 24 * 60 * 60 * 1000 },
  { id: "15d", label: "15 dias", ms: 15 * 24 * 60 * 60 * 1000 },
  { id: "30d", label: "30 dias", ms: 30 * 24 * 60 * 60 * 1000 },
];

const EXPIRY_MS = Object.fromEntries(SHARE_EXPIRY_OPTIONS.map((item) => [item.id, item.ms]));

export function resolveShareExpiry(visibility, ttl, now = Date.now()) {
  if (visibility === "public") {
    return { visibility: "public", expiresAt: null };
  }
  if (visibility !== "expiring") {
    throw new Error("Escolha se o link será público ou com expiração");
  }
  const ms = EXPIRY_MS[ttl];
  if (!ms) throw new Error("Prazo de expiração inválido");
  return { visibility: "expiring", expiresAt: new Date(now + ms) };
}

export function createShareToken() {
  return randomBytes(32).toString("base64url");
}

export function hashShareToken(token) {
  return createHash("sha256").update(String(token || ""), "utf8").digest("hex");
}

function sanitizeAttachment(att) {
  const dataUrl = typeof att?.dataUrl === "string" ? att.dataUrl : "";
  if (!dataUrl.startsWith("data:image/")) return null;
  return {
    name: typeof att?.name === "string" ? att.name.slice(0, 180) : "imagem",
    dataUrl,
  };
}

export function sanitizeShareSnapshot(messages) {
  if (!Array.isArray(messages)) return [];
  const snapshot = [];
  for (const message of messages) {
    if (!message || message.status === "streaming") continue;
    const content = typeof message.content === "string" ? message.content : "";
    const attachments = Array.isArray(message.attachments)
      ? message.attachments.map(sanitizeAttachment).filter(Boolean)
      : [];
    if (!content && attachments.length === 0) continue;
    const item = {
      id: typeof message.id === "string" ? message.id : `msg_${snapshot.length + 1}`,
      role: message.role === "assistant" ? "assistant" : "user",
      content,
    };
    if (attachments.length > 0) item.attachments = attachments;
    snapshot.push(item);
  }
  return snapshot;
}

export function isShareExpired(expiresAt, now = Date.now()) {
  if (!expiresAt) return false;
  const time = expiresAt instanceof Date ? expiresAt.getTime() : Date.parse(expiresAt);
  return Number.isFinite(time) && time <= now;
}

export function publicSharePayload(row) {
  return {
    messages: sanitizeShareSnapshot(row?.snapshot),
  };
}

export function maskShareEmail(email) {
  const value = String(email || "").trim().toLowerCase();
  const at = value.indexOf("@");
  if (at < 1 || at === value.length - 1) return "";
  const local = value.slice(0, at);
  const domain = value.slice(at + 1);
  if (!domain.includes(".")) return "";
  return `${local[0]}***@${domain}`;
}

export function publicShareOwner(user) {
  return {
    name: typeof user?.name === "string" ? user.name.trim() : "",
    email: maskShareEmail(user?.email),
  };
}

function toPublicIso(value) {
  if (!value) return null;
  if (value instanceof Date && Number.isFinite(value.getTime())) return value.toISOString();
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? new Date(parsed).toISOString() : null;
}

export function publicShareMeta(row) {
  return {
    createdAt: toPublicIso(row?.createdAt),
    expiresAt: toPublicIso(row?.expiresAt),
  };
}
