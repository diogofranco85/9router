import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { getSettings, getUserByEmail, getUserById } from "@/lib/localDb";
import {
  listPasskeysByUserId,
  getPasskeyByCredentialId,
  updatePasskeyCounter,
} from "@/lib/db/repos/passkeysRepo.js";
import {
  startPasskeyAuthentication,
  finishPasskeyAuthentication,
} from "@/lib/auth/passkeys.js";
import { setDashboardAuthCookie } from "@/lib/auth/dashboardSession";
import { permissionsFromUser } from "@/lib/auth/accessControl";
import { isBifrostOnlyAuth } from "@/lib/auth/oidc";
import { checkLock, recordFail, recordSuccess, getClientIp } from "@/lib/auth/loginLimiter";

const NO_STORE = { "Cache-Control": "no-store" };

/**
 * Passkey as primary login (password OR passkey), not MFA after password.
 * POST { action: "options", email? } → WebAuthn options
 * POST { action: "verify", challengeKey, response } → session cookie
 */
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

    const settings = await getSettings();
    if (isBifrostOnlyAuth(settings)) {
      return NextResponse.json({ error: "Passkey login is disabled. Sign in with Bifrost." }, { status: 403 });
    }
    if (settings.accessControlEnabled !== true) {
      return NextResponse.json({ error: "Passkey login requires access control" }, { status: 400 });
    }

    const body = await request.json();
    const action = body?.action || "options";

    if (action === "options") {
      const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
      let allowCredentials = [];
      if (email) {
        const user = await getUserByEmail(email);
        if (!user || user.isBlocked) {
          return NextResponse.json({ error: "No passkeys for this account" }, { status: 400 });
        }
        allowCredentials = await listPasskeysByUserId(user.id);
        if (allowCredentials.length === 0) {
          return NextResponse.json({ error: "No passkeys for this account" }, { status: 400 });
        }
      }

      const { options, challengeKey } = await startPasskeyAuthentication({
        request,
        allowCredentials,
      });
      return NextResponse.json({ options, challengeKey }, { headers: NO_STORE });
    }

    if (action === "verify") {
      const credentialId = body?.response?.id;
      const passkey = await getPasskeyByCredentialId(credentialId);
      if (!passkey) {
        const { remainingBeforeLock } = recordFail(ip);
        return NextResponse.json(
          { error: `Unknown passkey. ${remainingBeforeLock} attempt(s) left before lockout.`, remainingBeforeLock },
          { status: 401 },
        );
      }

      const user = await getUserById(passkey.userId);
      if (!user || user.isBlocked) {
        return NextResponse.json({ error: "Account unavailable" }, { status: 403 });
      }

      try {
        const result = await finishPasskeyAuthentication({
          request,
          challengeKey: body.challengeKey,
          response: body.response,
          passkey,
        });
        await updatePasskeyCounter(passkey.id, result.newCounter);
      } catch (err) {
        const { remainingBeforeLock } = recordFail(ip);
        console.log("[passkey-login] verify failed:", err.message);
        return NextResponse.json(
          { error: `Passkey verification failed. ${remainingBeforeLock} attempt(s) left before lockout.`, remainingBeforeLock },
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
    }

    return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  } catch (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
