import { NextResponse } from "next/server";
import { createChatShareLink } from "@/lib/localDb";
import { getAccessSession, PERMS, hasPerm } from "@/lib/auth/accessControl";

export const dynamic = "force-dynamic";

export async function POST(request) {
  try {
    const access = await getAccessSession();
    if (!access?.authenticated || !hasPerm(access, PERMS.chat)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (!access.userId) {
      return NextResponse.json(
        { error: "Compartilhar chats exige uma conta de usuário registrada." },
        { status: 400 },
      );
    }

    const body = await request.json().catch(() => ({}));
    const result = await createChatShareLink({
      ownerUserId: access.userId,
      sourceSessionId: typeof body.sourceSessionId === "string" ? body.sourceSessionId : "",
      visibility: typeof body.visibility === "string" ? body.visibility : "",
      ttl: typeof body.ttl === "string" ? body.ttl : "",
    });

    return NextResponse.json(result, { status: 201 });
  } catch (error) {
    const msg = error.message || "Falha ao gerar o link";
    const status = /obrigat|encontrado|inválid|escolha|mensagens|registrados/i.test(msg) ? 400 : 500;
    return NextResponse.json({ error: msg }, { status });
  }
}
