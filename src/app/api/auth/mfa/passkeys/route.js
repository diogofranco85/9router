import { NextResponse } from "next/server";
import { requireSession } from "@/lib/auth/accessControl";
import {
  listPasskeysByUserId,
  createPasskey,
  deletePasskey,
  renamePasskey,
  toPublicPasskey,
} from "@/lib/db/repos/passkeysRepo.js";
import { getUserById } from "@/lib/db/repos/usersRepo.js";
import {
  startPasskeyRegistration,
  finishPasskeyRegistration,
} from "@/lib/auth/passkeys.js";

export const dynamic = "force-dynamic";

export async function GET() {
  const gate = await requireSession();
  if (gate.error) return gate.error;
  if (!gate.session.userId) {
    return NextResponse.json({ error: "Passkeys are only available for user accounts" }, { status: 400 });
  }
  const passkeys = await listPasskeysByUserId(gate.session.userId);
  return NextResponse.json({ passkeys: passkeys.map(toPublicPasskey) });
}

export async function POST(request) {
  const gate = await requireSession();
  if (gate.error) return gate.error;
  if (!gate.session.userId) {
    return NextResponse.json({ error: "Passkeys are only available for user accounts" }, { status: 400 });
  }

  try {
    const body = await request.json();
    const action = body?.action || "options";
    const userId = gate.session.userId;
    const user = await getUserById(userId);
    if (!user) return NextResponse.json({ error: "User not found" }, { status: 404 });

    if (action === "options") {
      const existing = await listPasskeysByUserId(userId);
      const { options, challengeKey } = await startPasskeyRegistration({
        request,
        user,
        existingPasskeys: existing,
      });
      return NextResponse.json({ options, challengeKey });
    }

    if (action === "register") {
      const registered = await finishPasskeyRegistration({
        request,
        userId,
        challengeKey: body.challengeKey,
        response: body.response,
        expectedName: body.name,
      });
      const passkey = await createPasskey(userId, registered);
      return NextResponse.json({ passkey: toPublicPasskey(passkey) }, { status: 201 });
    }

    if (action === "rename") {
      const updated = await renamePasskey(body.id, userId, body.name);
      if (!updated) return NextResponse.json({ error: "Passkey not found" }, { status: 404 });
      return NextResponse.json({ passkey: toPublicPasskey(updated) });
    }

    if (action === "delete") {
      const ok = await deletePasskey(body.id, userId);
      if (!ok) return NextResponse.json({ error: "Passkey not found" }, { status: 404 });
      return NextResponse.json({ ok: true });
    }

    return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  } catch (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
