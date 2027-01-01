import { NextResponse } from "next/server";
import { getApiKeys, createApiKey } from "@/lib/localDb";
import { publicApiKeyView } from "@/lib/auth/apiKeyCrypto.js";
import { getApiKeyPeriodUsage } from "@/lib/db/index.js";
import { getConsistentMachineId } from "@/shared/utils/machineId";
import { requireSession } from "@/lib/auth/accessControl";
import { keyLimitStatus, validateKeyLimitInput } from "@/shared/utils/keyLimits.js";
import { API_KEY_NAME_MAX_LENGTH, API_KEY_NOTE_MAX_LENGTH } from "@/shared/constants/apiKeys.js";

export const dynamic = "force-dynamic";

// GET /api/keys - List API keys (scoped to user when logged in as user)
export async function GET() {
  const gate = await requireSession();
  if (gate.error) return gate.error;

  try {
    const { session } = gate;
    let keys;
    if (session.userId) {
      keys = await getApiKeys({ userId: session.userId });
    } else if (session.isLegacyAdmin) {
      keys = await getApiKeys();
    } else {
      keys = [];
    }

    const visible = [];
    for (const k of keys) {
      const usage = k.limit ? await getApiKeyPeriodUsage(k.key, k.limit.reset) : null;
      visible.push({
        ...publicApiKeyView(k),
        limitStatus: keyLimitStatus(k, usage),
      });
    }

    return NextResponse.json({ keys: visible });
  } catch (error) {
    console.log("Error fetching keys:", error);
    return NextResponse.json({ error: "Failed to fetch keys" }, { status: 500 });
  }
}

// POST /api/keys - Create new API key
export async function POST(request) {
  const gate = await requireSession();
  if (gate.error) return gate.error;

  try {
    const { session } = gate;
    const body = await request.json();
    const { name } = body;

    if (!name || typeof name !== "string" || !name.trim()) {
      return NextResponse.json({ error: "Name is required" }, { status: 400 });
    }
    const trimmedName = name.trim();
    if (trimmedName.length > API_KEY_NAME_MAX_LENGTH) {
      return NextResponse.json(
        { error: `Name must be ${API_KEY_NAME_MAX_LENGTH} characters or fewer` },
        { status: 400 },
      );
    }

    if (session.userId && !session.permissions?.api) {
      return NextResponse.json({ error: "Missing permission: api" }, { status: 403 });
    }

    const limits = validateKeyLimitInput(body);
    if (!limits.ok) return NextResponse.json({ error: limits.error }, { status: 400 });

    let note = null;
    if (body.note !== undefined) {
      if (body.note !== null && typeof body.note !== "string") {
        return NextResponse.json({ error: "Note must be a string" }, { status: 400 });
      }
      const trimmedNote = (body.note || "").trim();
      if (trimmedNote.length > API_KEY_NOTE_MAX_LENGTH) {
        return NextResponse.json(
          { error: `Note must be ${API_KEY_NOTE_MAX_LENGTH} characters or fewer` },
          { status: 400 },
        );
      }
      note = trimmedNote || null;
    }

    const machineId = await getConsistentMachineId();
    const apiKey = await createApiKey(trimmedName, machineId, {
      userId: session.userId || null,
      note,
      ...limits.value,
    });

    return NextResponse.json({
      key: apiKey.key,
      name: apiKey.name,
      id: apiKey.id,
      machineId: apiKey.machineId,
      userId: apiKey.userId,
      limit: apiKey.limit,
      expiresAt: apiKey.expiresAt,
    }, { status: 201 });
  } catch (error) {
    console.log("Error creating key:", error);
    return NextResponse.json({ error: "Failed to create key" }, { status: 500 });
  }
}
