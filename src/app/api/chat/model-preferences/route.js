import { NextResponse } from "next/server";
import { getChatUserPreference, saveChatUserPreference } from "@/lib/localDb";
import { getAccessSession, PERMS, hasPerm } from "@/lib/auth/accessControl";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const access = await getAccessSession();
    if (!access?.authenticated || !hasPerm(access, PERMS.chat)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (!access.userId) {
      return NextResponse.json({ enabledModelIds: null });
    }
    const preference = await getChatUserPreference(access.userId);
    return NextResponse.json({ enabledModelIds: preference.enabledModelIds });
  } catch (error) {
    console.log("Error fetching chat model preferences:", error);
    return NextResponse.json({ error: "Failed to fetch chat model preferences" }, { status: 500 });
  }
}

export async function PUT(request) {
  try {
    const access = await getAccessSession();
    if (!access?.authenticated || !hasPerm(access, PERMS.chat)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (!access.userId) {
      return NextResponse.json(
        { error: "Salvar modelos do chat exige uma conta de usuário registrada." },
        { status: 400 },
      );
    }
    const body = await request.json().catch(() => ({}));
    const preference = await saveChatUserPreference(access.userId, body.enabledModelIds);
    return NextResponse.json({ enabledModelIds: preference.enabledModelIds });
  } catch (error) {
    const msg = error.message || "Falha ao salvar os modelos do chat";
    const status = /pelo menos|registrados|Escolha/i.test(msg) ? 400 : 500;
    return NextResponse.json({ error: msg }, { status });
  }
}
