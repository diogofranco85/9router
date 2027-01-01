import { describe, expect, it } from "vitest";
import {
  isStaleChatSessionSave,
  mergePersistedChatMessages,
} from "../../src/lib/chatSessionMessages.js";

const userMsg = {
  id: "u1",
  role: "user",
  content: "escreva um codigo em java de um hello word",
  createdAt: "2027-01-01T00:00:00.000Z",
};

const stubAssistant = {
  id: "a1",
  role: "assistant",
  content: "",
  status: "streaming",
  createdAt: "2027-01-01T00:00:01.000Z",
};

const doneAssistant = {
  id: "a1",
  role: "assistant",
  content: "```java\npublic class HelloWorld {\n  public static void main(String[] args) {\n    System.out.println(\"Hello, World!\");\n  }\n}\n```",
  status: "done",
  createdAt: "2027-01-01T00:00:01.000Z",
};

describe("chat session persist", () => {
  it("keeps a completed assistant reply with code fences when a later stub write arrives", () => {
    const existing = [userMsg, doneAssistant];
    const incoming = [userMsg, stubAssistant];
    const merged = mergePersistedChatMessages(existing, incoming);

    expect(merged).toHaveLength(2);
    expect(merged[1].status).toBe("done");
    expect(merged[1].content).toContain("```java");
    expect(merged[1].content).toContain("Hello, World!");
  });

  it("accepts a newer completed snapshot over an empty streaming stub", () => {
    const existing = [userMsg, stubAssistant];
    const incoming = [userMsg, doneAssistant];
    const merged = mergePersistedChatMessages(existing, incoming);

    expect(merged[1].status).toBe("done");
    expect(merged[1].content).toContain("```java");
  });

  it("does not drop a previous completed turn when a shorter stale snapshot is written", () => {
    const existing = [
      { id: "u0", role: "user", content: "feliz ano novo", createdAt: "2027-01-01T00:00:00.000Z" },
      { id: "a0", role: "assistant", content: "Olá! Feliz Ano Novo!", status: "done", createdAt: "2027-01-01T00:00:01.000Z" },
      userMsg,
      doneAssistant,
    ];
    const incoming = existing.slice(0, 2);
    const merged = mergePersistedChatMessages(existing, incoming);

    expect(merged).toHaveLength(4);
    expect(merged[3].content).toContain("```java");
  });

  it("treats a saved stub as stale compared with the local completed session", () => {
    const local = {
      id: "s1",
      updatedAt: "2027-01-01T00:00:10.000Z",
      messages: [userMsg, doneAssistant],
    };
    const saved = {
      id: "s1",
      updatedAt: "2027-01-01T00:00:02.000Z",
      messages: [userMsg, stubAssistant],
    };

    expect(isStaleChatSessionSave(local, saved)).toBe(true);
    expect(isStaleChatSessionSave(saved, local)).toBe(false);
  });
});
