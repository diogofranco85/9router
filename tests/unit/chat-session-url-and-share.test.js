import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { finalizeAssistantChatSession } from "../../src/lib/chatSessionMessages.js";
import { sanitizeShareSnapshot } from "../../src/lib/chatShareLink.js";

const helloWorld = "```java\npublic class HelloWorld {\n  public static void main(String[] args) {\n    System.out.println(\"Hello, World!\");\n  }\n}\n```";

describe("chat persist after stream", () => {
  it("builds a persistable snapshot with the completed assistant reply and code fences", () => {
    const session = {
      id: "sess-1",
      title: "New chat",
      messages: [
        { id: "u1", role: "user", content: "feliz ano novo" },
        { id: "a1", role: "assistant", content: "", status: "streaming" },
      ],
    };

    const snapshot = finalizeAssistantChatSession(session, {
      assistantMessageId: "a1",
      content: helloWorld,
      status: "done",
      fallbackTitle: "feliz ano novo",
    });

    expect(snapshot.messages).toHaveLength(2);
    expect(snapshot.messages[1].status).toBe("done");
    expect(snapshot.messages[1].content).toContain("```java");
    expect(snapshot.title).toBe("feliz ano novo");
  });

  it("keeps completed assistant code in the public share snapshot", () => {
    const snapshot = sanitizeShareSnapshot([
      { id: "u1", role: "user", content: "feliz ano novo" },
      { id: "a1", role: "assistant", content: "Olá! Feliz Ano Novo!", status: "done" },
      { id: "u2", role: "user", content: "escreva um codigo em java de um hello world" },
      { id: "a2", role: "assistant", content: helloWorld, status: "done" },
    ]);

    expect(snapshot).toHaveLength(4);
    expect(snapshot[3].content).toContain("```java");
  });

  it("does not persist the completed reply from a React state updater side effect", () => {
    const source = readFileSync(resolve("../src/app/chat/ChatPageClient.js"), "utf8");
    expect(source).toMatch(/finalizeAssistantChatSession/);
    expect(source).not.toMatch(/let snapshot = null/);
    expect(source).toMatch(/await saveSessionSnapshot/);
  });
});

describe("chat session url", () => {
  it("puts the chat id in the browser URL", () => {
    const page = readFileSync(resolve("../src/app/chat/[sessionId]/page.js"), "utf8");
    const client = readFileSync(resolve("../src/app/chat/ChatPageClient.js"), "utf8");
    const index = readFileSync(resolve("../src/app/chat/page.js"), "utf8");

    expect(page).toMatch(/sessionId/);
    expect(client).toMatch(/chatSessionPath/);
    expect(client).toMatch(/router\.(push|replace)/);
    expect(index).toMatch(/ChatPageClient|redirect/);
    const helper = readFileSync(resolve("../src/lib/chatSessionMessages.js"), "utf8");
    expect(helper).toMatch(/\/chat\/\$\{sessionId\}/);
  });
});
