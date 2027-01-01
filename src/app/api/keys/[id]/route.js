import { NextResponse } from "next/server";
import { getApiKeyById, updateApiKey, revealApiKeyById } from "@/lib/localDb";
import { requireSession } from "@/lib/auth/accessControl";
import { publicApiKeyView } from "@/lib/auth/apiKeyCrypto.js";
import { validateKeyAccessInput } from "@/shared/utils/keyAccess.js";
import { validateKeyLimitInput } from "@/shared/utils/keyLimits.js";
import { API_KEY_NAME_MAX_LENGTH, API_KEY_NOTE_MAX_LENGTH } from "@/shared/constants/apiKeys.js";

async function assertKeyAccess(session, key) {
  if (!key) return { error: NextResponse.json({ error: "Key not found" }, { status: 404 }) };
  if (session.isLegacyAdmin) return { ok: true };
  if (session.userId && key.userId === session.userId) return { ok: true };
  return { error: NextResponse.json({ error: "Key not found" }, { status: 404 }) };
}

// GET /api/keys/[id]
export async function GET(request, { params }) {
  const gate = await requireSession();
  if (gate.error) return gate.error;

  try {
    const { id } = await params;
    const key = await getApiKeyById(id);
    const access = await assertKeyAccess(gate.session, key);
    if (access.error) return access.error;
    const reveal = new URL(request.url).searchParams.get("reveal") === "1";
    if (reveal) {
      const plain = await revealApiKeyById(id);
      if (!plain) return NextResponse.json({ error: "Key cannot be revealed" }, { status: 404 });
      return NextResponse.json({ key: { ...publicApiKeyView(key), key: plain } });
    }
    return NextResponse.json({ key: publicApiKeyView(key) });
  } catch (error) {
    console.log("Error fetching key:", error);
    return NextResponse.json({ error: "Failed to fetch key" }, { status: 500 });
  }
}

// PUT /api/keys/[id] - Update key metadata / limits / active flag
export async function PUT(request, { params }) {
  const gate = await requireSession();
  if (gate.error) return gate.error;

  try {
    const { id } = await params;
    const body = await request.json();
    const { isActive, access, name, note } = body;

    const existing = await getApiKeyById(id);
    const ownership = await assertKeyAccess(gate.session, existing);
    if (ownership.error) return ownership.error;

    const updateData = {};
    if (isActive !== undefined) updateData.isActive = isActive;

    if (name !== undefined) {
      if (typeof name !== "string" || !name.trim()) {
        return NextResponse.json({ error: "Name is required" }, { status: 400 });
      }
      const trimmed = name.trim();
      if (trimmed.length > API_KEY_NAME_MAX_LENGTH) {
        return NextResponse.json(
          { error: `Name must be ${API_KEY_NAME_MAX_LENGTH} characters or fewer` },
          { status: 400 },
        );
      }
      updateData.name = trimmed;
    }

    if (note !== undefined) {
      if (note !== null && typeof note !== "string") {
        return NextResponse.json({ error: "Note must be a string" }, { status: 400 });
      }
      const trimmed = (note || "").trim();
      if (trimmed.length > API_KEY_NOTE_MAX_LENGTH) {
        return NextResponse.json(
          { error: `Note must be ${API_KEY_NOTE_MAX_LENGTH} characters or fewer` },
          { status: 400 },
        );
      }
      updateData.note = trimmed || null;
    }

    if (access !== undefined) {
      const checked = validateKeyAccessInput(access);
      if (!checked.ok) return NextResponse.json({ error: checked.error }, { status: 400 });
      updateData.access = checked.value;
    }

    const limits = validateKeyLimitInput(body);
    if (!limits.ok) return NextResponse.json({ error: limits.error }, { status: 400 });
    Object.assign(updateData, limits.value);

    const updated = await updateApiKey(id, updateData);
    return NextResponse.json({ key: publicApiKeyView(updated) });
  } catch (error) {
    console.log("Error updating key:", error);
    return NextResponse.json({ error: "Failed to update key" }, { status: 500 });
  }
}

// DELETE disabled — keys can only be disabled
export async function DELETE() {
  return NextResponse.json(
    { error: "API keys cannot be deleted. Disable them instead." },
    { status: 405 },
  );
}
