/**
 * MFA helpers: TOTP (otpauth) + short-lived MFA challenge JWTs.
 * Passkey WebAuthn options live in passkeys.js.
 */
import { SignJWT, jwtVerify } from "jose";
import { Secret, TOTP } from "otpauth";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { DATA_DIR } from "@/lib/dataDir";

const MFA_CHALLENGE_TTL = "5m";
const MFA_CHALLENGE_MAX_AGE_SEC = 5 * 60;

function loadJwtSecret() {
  if (process.env.JWT_SECRET) return process.env.JWT_SECRET;
  const file = path.join(DATA_DIR, "jwt-secret");
  try {
    return fs.readFileSync(file, "utf8").trim();
  } catch {
    /* fall through */
  }
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const generated = crypto.randomBytes(32).toString("hex");
  fs.writeFileSync(file, generated, { mode: 0o600 });
  return generated;
}

const SECRET = new TextEncoder().encode(loadJwtSecret());

export function generateTotpSecret() {
  return new Secret({ size: 20 }).base32;
}

export function buildTotp({ secret, label, issuer = "9Router" }) {
  return new TOTP({
    issuer,
    label: label || "user",
    algorithm: "SHA1",
    digits: 6,
    period: 30,
    secret: Secret.fromBase32(secret),
  });
}

export function totpKeyUri({ secret, email, issuer = "9Router" }) {
  return buildTotp({ secret, label: email, issuer }).toString();
}

export function verifyTotpCode(secret, code) {
  if (!secret || typeof code !== "string") return false;
  const cleaned = code.replace(/\s+/g, "");
  if (!/^\d{6}$/.test(cleaned)) return false;
  const delta = buildTotp({ secret }).validate({ token: cleaned, window: 1 });
  return delta !== null;
}

/** Pending MFA after password — no session cookie yet. */
export async function createMfaChallengeToken({ userId, email, methods }) {
  return new SignJWT({
    purpose: "mfa",
    userId,
    email,
    methods: Array.isArray(methods) ? methods : [],
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(MFA_CHALLENGE_TTL)
    .sign(SECRET);
}

export async function verifyMfaChallengeToken(token) {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, SECRET);
    if (payload.purpose !== "mfa" || !payload.userId) return null;
    return payload;
  } catch {
    return null;
  }
}

export { MFA_CHALLENGE_MAX_AGE_SEC };
