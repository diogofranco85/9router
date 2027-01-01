import { describe, expect, it } from "vitest";
import { detectAgentFromUserAgent } from "../../src/lib/usage/detectAgent.js";

describe("Live agent detection", () => {
  it("names the client agent from the User-Agent", () => {
    expect(detectAgentFromUserAgent("Cursor/1.2")).toBe("Cursor");
    expect(detectAgentFromUserAgent("claude-cli/2.0")).toBe("Claude Code");
    expect(detectAgentFromUserAgent("codex-cli/0.9")).toBe("Codex");
    expect(detectAgentFromUserAgent("")).toBe("Unknown");
  });
});
