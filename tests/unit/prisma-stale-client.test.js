import { describe, expect, it } from "vitest";
import { prismaClientNeedsRefresh } from "../../src/lib/db/client.js";

function fakeClient(userFields, extra = {}) {
  return {
    user: { findMany() {} },
    project: { findMany() {} },
    chatShare: { findMany() {} },
    chatShareLink: { findMany() {} },
    chatUserPreference: { findUnique() {} },
    _runtimeDataModel: {
      models: {
        User: { fields: userFields.map((name) => ({ name })) },
        ProviderConnection: { fields: [{ name: "tenantId" }] },
        ApiKey: { fields: extra.apiKeyFields || [{ name: "key" }, { name: "keyEncrypted" }] },
      },
    },
  };
}

describe("Prisma client refresh after schema generate", () => {
  it("recreates a cached client that still lacks bifrostRoles", () => {
    const stale = fakeClient(["id", "email", "bifrostUserId", "tenantId"]);
    expect(prismaClientNeedsRefresh(stale)).toBe(true);
  });

  it("keeps a client that already has the current SaaS fields", () => {
    const current = fakeClient(["id", "email", "bifrostUserId", "bifrostRoles", "tenantId"]);
    expect(prismaClientNeedsRefresh(current)).toBe(false);
  });
});
