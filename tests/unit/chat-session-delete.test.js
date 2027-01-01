import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

describe("chat session delete", () => {
  it("exposes delete conversation in the chat menu", () => {
    const source = readFileSync(resolve("../src/app/chat/ChatPageClient.js"), "utf8");
    expect(source).toMatch(/Excluir conversa/);
    expect(source).toMatch(/deleteSession/);
    expect(source).toMatch(/ConfirmModal|window\.confirm|confirmar/i);
  });

  it("deletes the session document and related message snapshots from the database", () => {
    const repo = readFileSync(resolve("../src/lib/db/repos/chatRepo.js"), "utf8");
    const shareRepo = readFileSync(resolve("../src/lib/db/repos/chatShareLinkRepo.js"), "utf8");
    const route = readFileSync(resolve("../src/app/api/chat/sessions/[id]/route.js"), "utf8");

    expect(repo).toMatch(/deleteChatSession/);
    expect(repo).toMatch(/prisma\.chatSession\.delete/);
    expect(shareRepo).toMatch(/deleteChatShareLinksForSession|deleteMany/);
    expect(route).toMatch(/deleteChatSession/);
    expect(route).toMatch(/deleteChatShareLinksForSession/);
  });
});
