import { NextResponse } from "next/server";

export async function POST() {
  return NextResponse.json(
    { error: "Shutdown is disabled on this hosted service." },
    { status: 403 },
  );
}
