import { NextResponse } from "next/server";
import { verifyMfaChallengeToken } from "@/lib/auth/mfa.js";
import { startPasskeyAuthentication } from "@/lib/auth/passkeys.js";
import { listPasskeysByUserId } from "@/lib/db/repos/passkeysRepo.js";

/** Public login MFA: get WebAuthn authentication options for the MFA challenge user. */
export async function POST(request) {
  try {
    const body = await request.json();
    const challenge = await verifyMfaChallengeToken(body?.mfaToken);
    if (!challenge) {
      return NextResponse.json({ error: "MFA challenge expired. Sign in again." }, { status: 401 });
    }
    if (!Array.isArray(challenge.methods) || !challenge.methods.includes("passkey")) {
      return NextResponse.json({ error: "Passkey MFA is not available for this login" }, { status: 400 });
    }

    const passkeys = await listPasskeysByUserId(challenge.userId);
    if (passkeys.length === 0) {
      return NextResponse.json({ error: "No passkeys registered" }, { status: 400 });
    }

    const { options, challengeKey } = await startPasskeyAuthentication({
      request,
      allowCredentials: passkeys,
    });

    return NextResponse.json({ options, challengeKey });
  } catch (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
