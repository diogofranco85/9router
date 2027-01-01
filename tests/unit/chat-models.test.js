import { describe, expect, it } from "vitest";
import {
  mergeChatProviderModels,
  normalizeChatLiveModel,
  normalizeChatStaticModel,
} from "../../src/app/chat/chatModels.js";

const claude = { id: "conn-1", provider: "claude", name: "Account 1" };

describe("chat model listing", () => {
  it("prefixes live Claude ids the same way as static catalog ids", () => {
    const live = normalizeChatLiveModel(
      { id: "claude-haiku-4-5-20251001", name: "Claude Haiku 4.5" },
      claude,
    );
    const catalog = normalizeChatStaticModel(
      { id: "claude-haiku-4-5-20251001", name: "Claude Haiku 4.5" },
      claude,
    );

    expect(live.id).toBe("claude/claude-haiku-4-5-20251001");
    expect(catalog.id).toBe(live.id);
  });

  it("does not list the same Claude model twice when static and live catalogs overlap", () => {
    const models = mergeChatProviderModels({
      connection: claude,
      staticModels: [
        { id: "claude-haiku-4-5-20251001", name: "Claude Haiku 4.5" },
        { id: "claude-sonnet-4-5", name: "Claude Sonnet 4.5" },
      ],
      liveModels: [
        { id: "claude-haiku-4-5-20251001", name: "Claude Haiku 4.5" },
        { id: "claude-sonnet-4-5", name: "Claude Sonnet 4.5" },
      ],
    });

    expect(models.map((model) => model.id)).toEqual([
      "claude/claude-haiku-4-5-20251001",
      "claude/claude-sonnet-4-5",
    ]);
    expect(new Set(models.map((model) => model.name)).size).toBe(models.length);
  });
});
