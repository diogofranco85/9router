import { NextResponse } from "next/server";
import QRCode from "qrcode";
import { requireSession } from "@/lib/auth/accessControl";
import {
  generateTotpSecret,
  totpKeyUri,
  verifyTotpCode,
} from "@/lib/auth/mfa.js";
import {
  getUserById,
  setUserTotpSecret,
  enableUserTotp,
  disableUserTotp,
  verifyUserPassword,
} from "@/lib/db/repos/usersRepo.js";

export const dynamic = "force-dynamic";

async function qrDataUrlFor(otpauthUrl) {
  return QRCode.toDataURL(otpauthUrl, {
    errorCorrectionLevel: "M",
    margin: 2,
    width: 220,
    color: { dark: "#000000", light: "#ffffff" },
  });
}

/** GET — current TOTP status + start setup (returns otpauth URI when beginning). */
export async function GET() {
  const gate = await requireSession();
  if (gate.error) return gate.error;
  if (!gate.session.userId) {
    return NextResponse.json({ error: "MFA is only available for user accounts" }, { status: 400 });
  }

  const user = await getUserById(gate.session.userId);
  if (!user) return NextResponse.json({ error: "User not found" }, { status: 404 });

  return NextResponse.json({
    totpEnabled: user.totpEnabled === true,
    totpUpdatedAt: user.totpUpdatedAt || null,
  });
}

/** POST — begin setup (new secret) or confirm/enable with code, or disable. */
export async function POST(request) {
  const gate = await requireSession();
  if (gate.error) return gate.error;
  if (!gate.session.userId) {
    return NextResponse.json({ error: "MFA is only available for user accounts" }, { status: 400 });
  }

  try {
    const body = await request.json();
    const action = body?.action || "begin";
    const userId = gate.session.userId;

    if (action === "begin") {
      const secret = generateTotpSecret();
      const user = await setUserTotpSecret(userId, secret);
      const uri = totpKeyUri({ secret, email: user.email });
      const qrDataUrl = await qrDataUrlFor(uri);
      return NextResponse.json({
        secret,
        otpauthUrl: uri,
        qrDataUrl,
        totpEnabled: false,
      });
    }

    if (action === "confirm") {
      const user = await getUserById(userId, { includeTotpSecret: true });
      if (!user?.totpSecret) {
        return NextResponse.json({ error: "Start TOTP setup first" }, { status: 400 });
      }
      if (!verifyTotpCode(user.totpSecret, body?.code)) {
        return NextResponse.json({ error: "Invalid authenticator code" }, { status: 400 });
      }
      const enabled = await enableUserTotp(userId);
      return NextResponse.json({ totpEnabled: true, totpUpdatedAt: enabled.totpUpdatedAt });
    }

    if (action === "disable") {
      const user = await getUserById(userId, { includeHash: true, includeTotpSecret: true });
      if (!user) return NextResponse.json({ error: "User not found" }, { status: 404 });
      const passwordOk = await verifyUserPassword(user, body?.password);
      const totpOk = user.totpEnabled && verifyTotpCode(user.totpSecret, body?.code);
      if (!passwordOk && !totpOk) {
        return NextResponse.json({ error: "Confirm with password or current TOTP code" }, { status: 401 });
      }
      await disableUserTotp(userId);
      return NextResponse.json({ totpEnabled: false });
    }

    return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  } catch (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
