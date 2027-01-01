function messageContent(message) {
  if (typeof message?.content === "string") return message.content;
  if (message?.content == null) return "";
  return String(message.content);
}

function isAssistantRegression(existing, incoming) {
  if (!existing || !incoming || existing.id !== incoming.id) return false;
  const existingContent = messageContent(existing);
  const incomingContent = messageContent(incoming);
  if (existing.status === "done" && incoming.status === "streaming") return true;
  if (existingContent && !incomingContent) return true;
  if (existingContent.length > incomingContent.length && incoming.status !== "done") return true;
  return false;
}

export function mergePersistedChatMessages(existingMessages, incomingMessages) {
  const existing = Array.isArray(existingMessages) ? existingMessages : [];
  const incoming = Array.isArray(incomingMessages) ? incomingMessages : [];

  if (incoming.length < existing.length) {
    return existing.map((message) => ({ ...message }));
  }

  const existingById = new Map(
    existing.filter((message) => message?.id).map((message) => [message.id, message]),
  );

  return incoming.map((message) => {
    const previous = existingById.get(message?.id);
    if (previous && isAssistantRegression(previous, message)) {
      return { ...previous };
    }
    return { ...message };
  });
}

export function finalizeAssistantChatSession(session, {
  assistantMessageId,
  content,
  status,
  fallbackTitle,
} = {}) {
  const current = session && typeof session === "object" ? session : { messages: [] };
  const messages = Array.isArray(current.messages) ? current.messages : [];
  const currentMsg = messages.find((message) => message.id === assistantMessageId);
  const nextContent = content != null && content !== ""
    ? content
    : (currentMsg?.content || "");

  return {
    ...current,
    messages: messages.map((message) => (
      message.id === assistantMessageId
        ? { ...message, content: nextContent, status }
        : { ...message }
    )),
    updatedAt: new Date().toISOString(),
    title: current.title === "New chat" && fallbackTitle
      ? fallbackTitle
      : current.title,
  };
}

export function chatSessionPath(sessionId) {
  return sessionId ? `/chat/${sessionId}` : "/chat";
}

export function isStaleChatSessionSave(localSession, savedSession) {
  if (!localSession || !savedSession) return false;
  const localMessages = Array.isArray(localSession.messages) ? localSession.messages : [];
  const savedMessages = Array.isArray(savedSession.messages) ? savedSession.messages : [];
  const merged = mergePersistedChatMessages(localMessages, savedMessages);

  if (localMessages.length > savedMessages.length) return true;
  if (merged.length > savedMessages.length) return true;

  const localLast = localMessages[localMessages.length - 1];
  const savedLast = savedMessages[savedMessages.length - 1];
  if (localLast && savedLast && localLast.id === savedLast.id) {
    if (messageContent(localLast).length > messageContent(savedLast).length) return true;
    if (localLast.status === "done" && savedLast.status === "streaming") return true;
  }

  return false;
}
