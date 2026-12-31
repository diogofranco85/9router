import { NextResponse } from "next/server";
import { readBifrostEnvConfig } from "@/lib/auth/bifrost";
import {
  applyBifrostWebhookEvent,
  readBifrostWebhookSecret,
  verifyBifrostWebhookSignature,
} from "@/lib/auth/bifrostWebhook";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = { "Cache-Control": "no-store" };

export async function POST(request) {
  const secret = readBifrostWebhookSecret();
  if (!secret) {
    return NextResponse.json(
      { error: "Webhook secret is not configured" },
      { status: 503, headers: NO_STORE_HEADERS },
    );
  }

  const rawBody = await request.text();
  const signature = request.headers.get("x-bifrost-signature") || "";
  if (!verifyBifrostWebhookSignature({ rawBody, signatureHeader: signature, secret })) {
    return NextResponse.json({ error: "Invalid webhook signature" }, { status: 401, headers: NO_STORE_HEADERS });
  }

  let payload;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ error: "Invalid webhook body" }, { status: 400, headers: NO_STORE_HEADERS });
  }

  const headerEvent = request.headers.get("x-bifrost-event");
  if (headerEvent && !payload.event) payload.event = headerEvent;

  const expectedAppId = readBifrostEnvConfig()?.clientId || (process.env.BIFROST_CLIENT_ID || "").trim();
  if (expectedAppId && payload.applicationId && payload.applicationId !== expectedAppId) {
    return NextResponse.json({ error: "Webhook application mismatch" }, { status: 401, headers: NO_STORE_HEADERS });
  }

  try {
    const result = await applyBifrostWebhookEvent({ payload });
    return NextResponse.json({ ok: true, ...result }, { headers: NO_STORE_HEADERS });
  } catch (error) {
    console.log("Bifrost webhook failed:", error?.message || error);
    return NextResponse.json({ error: "Webhook processing failed" }, { status: 500, headers: NO_STORE_HEADERS });
  }
}
