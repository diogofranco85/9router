import { NextResponse } from "next/server";
import { getPublicChatShare } from "@/lib/localDb";

export const dynamic = "force-dynamic";

export async function GET(_request, { params }) {
  try {
    const { token } = await params;
    const share = await getPublicChatShare(token);
    if (share.status === "expired") {
      return NextResponse.json({ error: "Este link expirou" }, { status: 410 });
    }
    if (share.status !== "ok") {
      return NextResponse.json({ error: "Link não encontrado" }, { status: 404 });
    }
    return NextResponse.json(
      {
        messages: share.messages,
        sharedBy: share.sharedBy,
        createdAt: share.createdAt,
        expiresAt: share.expiresAt,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    return NextResponse.json({ error: "Falha ao abrir o chat compartilhado" }, { status: 500 });
  }
}
