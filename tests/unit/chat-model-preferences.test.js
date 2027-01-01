import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  filterChatProviderGroups,
  isChatModelEnabled,
  normalizeEnabledChatModelIds,
} from "../../src/lib/chatModelPreferences.js";
import { prismaClientNeedsRefresh } from "../../src/lib/db/client.js";

const groups = [
  {
    providerId: "claude",
    providerName: "Claude",
    models: [
      { id: "claude/haiku", requestModel: "claude/haiku", name: "Haiku" },
      { id: "claude/sonnet", requestModel: "claude/sonnet", name: "Sonnet" },
    ],
  },
  {
    providerId: "openai",
    providerName: "OpenAI",
    models: [{ id: "openai/gpt-4.1", requestModel: "openai/gpt-4.1", name: "GPT-4.1" }],
  },
];

describe("chat model preferences", () => {
  it("keeps every model when the user has not chosen a subset", () => {
    expect(filterChatProviderGroups(groups, null)).toEqual(groups);
    expect(isChatModelEnabled("claude/haiku", null)).toBe(true);
  });

  it("shows only the models the user left enabled", () => {
    const filtered = filterChatProviderGroups(groups, ["claude/sonnet", "openai/gpt-4.1"]);
    expect(filtered).toEqual([
      {
        providerId: "claude",
        providerName: "Claude",
        models: [{ id: "claude/sonnet", requestModel: "claude/sonnet", name: "Sonnet" }],
      },
      {
        providerId: "openai",
        providerName: "OpenAI",
        models: [{ id: "openai/gpt-4.1", requestModel: "openai/gpt-4.1", name: "GPT-4.1" }],
      },
    ]);
    expect(isChatModelEnabled("claude/haiku", ["claude/sonnet"])).toBe(false);
    expect(isChatModelEnabled("claude/sonnet", ["claude/sonnet"])).toBe(true);
  });

  it("normalizes the saved model ids", () => {
    expect(normalizeEnabledChatModelIds([" claude/haiku ", "claude/haiku", "", 12, "openai/gpt-4.1"]))
      .toEqual(["claude/haiku", "openai/gpt-4.1"]);
  });
});

describe("chat model settings UI", () => {
  it("lets the chat user choose which models stay available", () => {
    const client = readFileSync(resolve("../src/app/chat/ChatPageClient.js"), "utf8");
    const modal = readFileSync(resolve("../src/app/chat/ChatModelSettingsModal.js"), "utf8");
    const route = readFileSync(resolve("../src/app/api/chat/model-preferences/route.js"), "utf8");
    const completions = readFileSync(resolve("../src/app/api/chat/completions/route.js"), "utf8");

    expect(client).toMatch(/ChatModelSettingsModal/);
    expect(client).toMatch(/filterChatProviderGroups/);
    expect(modal).toMatch(/\/api\/chat\/model-preferences/);
    expect(modal).toMatch(/Modelos disponíveis/);
    expect(route).toMatch(/enabledModelIds/);
    expect(completions).toMatch(/isChatModelEnabled/);
  });

  it("stores preferences per user in both Prisma schemas", () => {
    const mongo = readFileSync(resolve("../prisma/mongodb/schema.prisma"), "utf8");
    const postgres = readFileSync(resolve("../prisma/postgres/schema.prisma"), "utf8");
    expect(mongo).toMatch(/model ChatUserPreference/);
    expect(postgres).toMatch(/model ChatUserPreference/);
  });

  it("refreshes a Prisma client that still lacks chat user preferences", () => {
    const stale = {
      user: { findMany() {} },
      project: { findMany() {} },
      chatShare: { findMany() {} },
      chatShareLink: { findMany() {} },
      _runtimeDataModel: {
        models: {
          User: { fields: [{ name: "bifrostUserId" }, { name: "bifrostRoles" }, { name: "tenantId" }] },
          ProviderConnection: { fields: [{ name: "tenantId" }] },
          ApiKey: { fields: [{ name: "keyEncrypted" }] },
        },
      },
    };
    expect(prismaClientNeedsRefresh(stale)).toBe(true);
  });
});
