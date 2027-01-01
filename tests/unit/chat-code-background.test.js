import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

describe("chat code display", () => {
  it("keeps the code chrome and removes only the displayed-code background", () => {
    const css = readFileSync(resolve("../src/app/globals.css"), "utf8");
    const block = css.match(/\.chat-code \{[\s\S]*?\n\}/)?.[0] || "";
    const head = css.match(/\.chat-code-head \{[\s\S]*?\n\}/)?.[0] || "";
    const inline = css.match(/\.chat-markdown :not\(\.chat-code\) > code \{[\s\S]*?\n\}/)?.[0] || "";
    const code = css.match(/\.chat-code-pre code,[\s\S]*?\n\}/)?.[0] || "";

    expect(block).toMatch(/background:\s*transparent/);
    expect(block).not.toMatch(/background:\s*var\(--code-bg\)/);
    expect(head).toMatch(/background:\s*var\(--color-bg-alt\)/);
    expect(inline).toMatch(/background:\s*var\(--color-bg-alt\)/);
    expect(code).toMatch(/background:\s*transparent/);
  });
});
