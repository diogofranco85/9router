import { NextResponse } from "next/server";
import { getAccessSession, PERMS, hasPerm } from "@/lib/auth/accessControl";

export const dynamic = "force-dynamic";

export async function POST() {
  const access = await getAccessSession();
  if (!access?.authenticated || !hasPerm(access, PERMS.chat)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  return NextResponse.json(
    { error: "O compartilhamento com usuários da aplicação foi substituído por links." },
    { status: 410 },
  );
}
