import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { getUserById } from "@/lib/db/repos/usersRepo.js";
import {
  getPasskeyByCredentialId,
  updatePasskeyCounter,
} from "@/lib/db/repos/passkeysRepo.js";
import { verifyMfaChallengeToken, verifyTotpCode } from "@/lib/auth/mfa.js";
import { finishPasskeyAuthentication } from "@/lib/auth/passkeys.js";
import { setDashboardAuthCookie } from "@/lib/auth/dashboardSession";
import { permissionsFromUser } from "@/lib/auth/accessControl";
import { checkLock, recordFail, recordSuccess, getClientIp } from "@/lib/auth/loginLimiter";

const NO_STORE = { "Cache-Control": "no-store" };

export async function POST(request) {
  try {
    const ip = getClientIp(request);
    const lock = checkLock(ip);
    if (lock.locked) {
      return NextResponse.json(
        { error: `Too many failed attempts. Try again in ${lock.retryAfter}s.`, retryAfter: lock.retryAfter },
        { status: 429, headers: { "Retry-After": String(lock.retryAfter) } },
      );
    }

    const body = await request.json();
    const mfaToken = typeof body?.mfaToken === "string" ? body.mfaToken : "";
    const method = typeof body?.method === "string" ? body.method : "";
    const challenge = await verifyMfaChallengeToken(mfaToken);
    if (!challenge) {
      return NextResponse.json({ error: "MFA challenge expired. Sign in again." }, { status: 401 });
    }

    const user = await getUserById(challenge.userId, { includeTotpSecret: true });
    if (!user || user.isBlocked) {
      return NextResponse.json({ error: "Account unavailable" }, { status: 403 });
    }

    let ok = false;
    if (method === "totp") {
      if (!user.totpEnabled || !user.totpSecret) {
        return NextResponse.json({ error: "TOTP is not enabled for this account" }, { status: 400 });
      }
      ok = verifyTotpCode(user.totpSecret, body?.code);
    } else if (method === "passkey") {
      const credentialId = body?.response?.id;
      const passkey = await getPasskeyByCredentialId(credentialId);
      if (!passkey || passkey.userId !== user.id) {
        return NextResponse.json({ error: "Unknown passkey" }, { status: 401 });
      }
      try {
        const result = await finishPasskeyAuthentication({
          request,
          challengeKey: body.challengeKey,
          response: body.response,
          passkey,
        });
        await updatePasskeyCounter(passkey.id, result.newCounter);
        ok = true;
      } catch (err) {
        ok = false;
        console.log("[mfa] passkey verify failed:", err.message);
      }
    } else {
      return NextResponse.json({ error: "Unsupported MFA method" }, { status: 400 });
    }

    if (!ok) {
      const { remainingBeforeLock } = recordFail(ip);
      return NextResponse.json(
        { error: `Invalid MFA code. ${remainingBeforeLock} attempt(s) left before lockout.`, remainingBeforeLock },
        { status: 401 },
      );
    }

    recordSuccess(ip);
    const permissions = permissionsFromUser(user);
    const cookieStore = await cookies();
    await setDashboardAuthCookie(cookieStore, request, {
      userId: user.id,
      email: user.email,
      mustChangePassword: user.mustChangePassword === true,
      permissions,
    });

    return NextResponse.json({
      success: true,
      mustChangePassword: user.mustChangePassword === true,
      permissions,
      user: { id: user.id, email: user.email, name: user.name },
    }, { headers: NO_STORE });
  } catch (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
