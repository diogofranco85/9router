import { NextResponse } from "next/server";
import { getAccessSession, PERMS, hasPerm } from "@/lib/auth/accessControl";

export const dynamic = "force-dynamic";

function gone() {
  return NextResponse.json(
    { error: "O compartilhamento com usuários da aplicação foi substituído por links." },
    { status: 410 },
  );
}

async function requireChat() {
  const access = await getAccessSession();
  if (!access?.authenticated || !hasPerm(access, PERMS.chat)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  return null;
}

export async function GET() {
  const denied = await requireChat();
  if (denied) return denied;
  return gone();
}

export async function POST() {
  const denied = await requireChat();
  if (denied) return denied;
  return gone();
}
