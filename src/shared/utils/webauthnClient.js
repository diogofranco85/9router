"use client";

import {
  startRegistration,
  startAuthentication,
  browserSupportsWebAuthn,
} from "@simplewebauthn/browser";

export function supportsPasskeys() {
  try {
    return browserSupportsWebAuthn();
  } catch {
    return false;
  }
}

export async function registerPasskey({ options, challengeKey, name }) {
  const response = await startRegistration({ optionsJSON: options });
  const res = await fetch("/api/auth/mfa/passkeys", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "register", challengeKey, response, name }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Failed to register passkey");
  return data.passkey;
}

/** Primary login with passkey (alternative to password). */
export async function authenticatePasskeyLogin({ email } = {}) {
  const optRes = await fetch("/api/auth/passkey/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      action: "options",
      ...(email ? { email } : {}),
    }),
  });
  const optData = await optRes.json().catch(() => ({}));
  if (!optRes.ok) throw new Error(optData.error || "Failed to start passkey login");

  const response = await startAuthentication({ optionsJSON: optData.options });
  const verifyRes = await fetch("/api/auth/passkey/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      action: "verify",
      challengeKey: optData.challengeKey,
      response,
    }),
  });
  const data = await verifyRes.json().catch(() => ({}));
  if (!verifyRes.ok) throw new Error(data.error || "Passkey verification failed");
  return data;
}
