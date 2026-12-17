/**
 * WebAuthn (passkey) registration & authentication via @simplewebauthn/server.
 */
import {
  generateRegistrationOptions,
  verifyRegistrationResponse,
  generateAuthenticationOptions,
  verifyAuthenticationResponse,
} from "@simplewebauthn/server";
import crypto from "node:crypto";

if (!global.__webauthnChallenges) {
  global.__webauthnChallenges = new Map();
}
const challenges = global.__webauthnChallenges;

const CHALLENGE_TTL_MS = 5 * 60 * 1000;

function pruneChallenges() {
  const now = Date.now();
  for (const [key, value] of challenges.entries()) {
    if (value.expiresAt <= now) challenges.delete(key);
  }
}

function putChallenge(key, data) {
  pruneChallenges();
  challenges.set(key, { ...data, expiresAt: Date.now() + CHALLENGE_TTL_MS });
}

function takeChallenge(key) {
  pruneChallenges();
  const entry = challenges.get(key);
  if (!entry) return null;
  challenges.delete(key);
  if (entry.expiresAt <= Date.now()) return null;
  return entry;
}

export function resolveRpConfig(request) {
  const configured =
    process.env.WEBAUTHN_RP_ID ||
    process.env.BASE_URL ||
    process.env.NEXT_PUBLIC_BASE_URL ||
    "";
  let origin =
    process.env.WEBAUTHN_ORIGIN ||
    process.env.BASE_URL ||
    process.env.NEXT_PUBLIC_BASE_URL ||
    "";
  let rpID = process.env.WEBAUTHN_RP_ID || "";

  try {
    if (configured) {
      const u = new URL(configured.includes("://") ? configured : `https://${configured}`);
      if (!rpID) rpID = u.hostname;
      if (!origin) origin = u.origin;
    }
  } catch {
    /* ignore */
  }

  const host = (request?.headers?.get?.("host") || "").split(":")[0];
  const proto = request?.headers?.get?.("x-forwarded-proto") || "https";
  if (!rpID && host) rpID = host;
  if (!origin && host) origin = `${proto}://${host}`;

  if (!rpID || !origin) {
    throw new Error("WebAuthn RP ID / origin could not be resolved. Set WEBAUTHN_RP_ID and WEBAUTHN_ORIGIN (or BASE_URL).");
  }

  return {
    rpID,
    rpName: process.env.WEBAUTHN_RP_NAME || "9Router",
    origin,
  };
}

function toUint8Array(base64urlOrBase64) {
  const b64 = String(base64urlOrBase64).replace(/-/g, "+").replace(/_/g, "/");
  const pad = b64.length % 4 === 0 ? "" : "=".repeat(4 - (b64.length % 4));
  return Uint8Array.from(Buffer.from(b64 + pad, "base64"));
}

function toBase64Url(buf) {
  return Buffer.from(buf)
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

export async function startPasskeyRegistration({ request, user, existingPasskeys }) {
  const { rpID, rpName } = resolveRpConfig(request);
  const options = await generateRegistrationOptions({
    rpName,
    rpID,
    userName: user.email,
    userDisplayName: user.name || user.email,
    userID: new TextEncoder().encode(user.id),
    attestationType: "none",
    excludeCredentials: (existingPasskeys || []).map((p) => ({
      id: p.credentialId,
      transports: p.transports || undefined,
    })),
    authenticatorSelection: {
      residentKey: "preferred",
      userVerification: "preferred",
    },
  });

  const challengeKey = `reg:${user.id}:${crypto.randomBytes(8).toString("hex")}`;
  putChallenge(challengeKey, { type: "reg", userId: user.id, challenge: options.challenge });
  return { options, challengeKey };
}

export async function finishPasskeyRegistration({
  request,
  userId,
  challengeKey,
  response,
  expectedName,
}) {
  const pending = takeChallenge(challengeKey);
  if (!pending || pending.type !== "reg" || pending.userId !== userId) {
    throw new Error("Passkey registration challenge expired or invalid");
  }
  const { rpID, origin } = resolveRpConfig(request);
  const verification = await verifyRegistrationResponse({
    response,
    expectedChallenge: pending.challenge,
    expectedOrigin: origin,
    expectedRPID: rpID,
  });
  if (!verification.verified || !verification.registrationInfo) {
    throw new Error("Passkey registration could not be verified");
  }
  const { credential, credentialDeviceType, credentialBackedUp } = verification.registrationInfo;
  return {
    credentialId: typeof credential.id === "string" ? credential.id : toBase64Url(credential.id),
    publicKey: toBase64Url(credential.publicKey),
    counter: credential.counter || 0,
    transports: response?.response?.transports || [],
    deviceType: credentialDeviceType || null,
    backedUp: !!credentialBackedUp,
    name: expectedName || "Passkey",
  };
}

export async function startPasskeyAuthentication({ request, allowCredentials }) {
  const { rpID } = resolveRpConfig(request);
  const options = await generateAuthenticationOptions({
    rpID,
    allowCredentials: (allowCredentials || []).map((p) => ({
      id: p.credentialId,
      transports: p.transports || undefined,
    })),
    userVerification: "preferred",
  });
  const challengeKey = `auth:${crypto.randomBytes(12).toString("hex")}`;
  putChallenge(challengeKey, {
    type: "auth",
    challenge: options.challenge,
    userId: allowCredentials?.[0]?.userId || null,
  });
  return { options, challengeKey };
}

export async function finishPasskeyAuthentication({
  request,
  challengeKey,
  response,
  passkey,
}) {
  const pending = takeChallenge(challengeKey);
  if (!pending || pending.type !== "auth") {
    throw new Error("Passkey authentication challenge expired or invalid");
  }
  if (pending.userId && passkey.userId !== pending.userId) {
    throw new Error("Passkey does not match challenge user");
  }
  const { rpID, origin } = resolveRpConfig(request);
  const verification = await verifyAuthenticationResponse({
    response,
    expectedChallenge: pending.challenge,
    expectedOrigin: origin,
    expectedRPID: rpID,
    credential: {
      id: passkey.credentialId,
      publicKey: toUint8Array(passkey.publicKey),
      counter: passkey.counter || 0,
      transports: passkey.transports || undefined,
    },
  });
  if (!verification.verified) {
    throw new Error("Passkey authentication failed");
  }
  return {
    newCounter: verification.authenticationInfo?.newCounter ?? passkey.counter,
  };
}
