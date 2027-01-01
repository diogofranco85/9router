import { beforeEach, expect, it, vi } from "vitest";
import { getKeyActivity } from "@/lib/db/repos/keyActivity.js";

const { findMany, getApiKeyById } = vi.hoisted(() => ({ findMany: vi.fn(), getApiKeyById: vi.fn() }));
vi.mock("@/lib/db/client.js", () => ({ getPrisma: () => ({ usageHistory: { findMany } }) }));
vi.mock("@/lib/db/repos/apiKeysRepo.js", () => ({ getApiKeyById }));

const session = { userId: "owner", tenantId: "workspace" };
const now = new Date("2027-01-01T15:00:00Z");
const row = { timestamp: now, model: "a", provider: "p", promptTokens: 100, completionTokens: 10, cost: 0.25 };

beforeEach(() => {
  vi.clearAllMocks();
  getApiKeyById.mockResolvedValue({ userId: "owner", key: "secret-test", keyHash: "hash-test", masked: "sk***", name: "Demo" });
});

it("rejects unknown and foreign keys without querying history", async () => {
  expect(await getKeyActivity({ ...session, userId: "other" }, "id", 7)).toBeNull();
  getApiKeyById.mockResolvedValueOnce(null);
  expect(await getKeyActivity(session, "missing", 7)).toBeNull();
  expect(findMany).not.toHaveBeenCalled();
});

it("scopes both periods to the key and separates missing cache information", async () => {
  findMany.mockResolvedValueOnce([
    { ...row, timestamp: new Date("2026-12-25T23:59:59Z") },
    { ...row, timestamp: new Date("2026-12-26T00:00:00Z"), tokens: { cached_tokens: 20 } },
    { ...row, model: "b" },
  ]);
  const result = await getKeyActivity(session, "id", 7, now);
  expect(findMany.mock.calls[0][0].where).toEqual({
    apiKey: { in: ["secret-test", "hash-test"] }, timestamp: { gte: new Date("2026-12-19T00:00:00Z"), lte: now },
  });
  expect(result.current).toMatchObject({ requests: 2, input: 200, output: 20, measured: 100, cached: 20, cost: 0.5 });
  expect(result.previous.requests).toBe(1);
  expect(result.timeline.map(day => day.requests)).toEqual([1, 0, 0, 0, 0, 0, 1]);
  expect(result.providers).toEqual([["p", 220]]);
  expect(result.models).toHaveLength(2);
  expect(JSON.stringify(result)).not.toMatch(/secret-test|hash-test/);
});
