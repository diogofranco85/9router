"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { cn } from "@/shared/utils/cn";
import MarkdownMessage from "./MarkdownMessage";
import ShareMessageModal from "./ShareMessageModal";
import ChatModelSettingsModal from "./ChatModelSettingsModal";
import { getModelsByProviderId } from "@/shared/constants/models";
import { useAppShell } from "@/shared/hooks/useAppShell";
import { mergeChatProviderModels } from "./chatModels";
import { filterChatProviderGroups } from "@/lib/chatModelPreferences";
import {
  chatSessionPath,
  finalizeAssistantChatSession,
  isStaleChatSessionSave,
} from "@/lib/chatSessionMessages";
import { ConfirmModal } from "@/shared/components/Modal";

const STORAGE_KEYS = {
  sessions: "chat.sessions",
  activeSessionId: "chat.activeSessionId",
  draft: "chat.draft",
  selectedModelId: "chat.selectedModelId",
  sidebarOpen: "chat.sidebarOpen",
  migrated: "chat.migratedToDb",
};

function createId() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  return `chat_${Date.now()}_${Math.random().toString(16).slice(2)}`;
}

function safeParse(value, fallback) {
  try {
    return JSON.parse(value);
  } catch {
    return fallback;
  }
}

async function apiJson(url, options = {}) {
  const response = await fetch(url, {
    cache: "no-store",
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(options.headers || {}),
    },
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error || data.message || `Request failed (${response.status})`);
  }
  return data;
}

async function persistSession(session) {
  if (!session?.id) return null;
  return apiJson(`/api/chat/sessions/${session.id}`, {
    method: "PUT",
    body: JSON.stringify({
      title: session.title,
      mode: session.mode,
      requestModel: session.requestModel,
      modelLabel: session.modelLabel,
      messages: session.messages || [],
      createdAt: session.createdAt,
      updatedAt: session.updatedAt,
    }),
  });
}

function textValue(value) {
  if (typeof value === "string") return value;
  if (value == null) return "";
  if (Array.isArray(value)) return value.map(textValue).filter(Boolean).join(" ");
  if (typeof value === "object") {
    if (typeof value.message === "string") return value.message;
    if (typeof value.error === "string") return value.error;
    try {
      return JSON.stringify(value);
    } catch {
      return String(value);
    }
  }
  return String(value);
}

function humanize(value = "") {
  return String(value)
    .replace(/[-_]/g, " ")
    .replace(/\b\w/g, (char) => char.toUpperCase())
    .trim() || "Unknown";
}

function makeSessionTitle(text = "") {
  const normalized = textValue(text).replace(/\s+/g, " ").trim();
  if (!normalized) return "New chat";
  return normalized.length > 52 ? `${normalized.slice(0, 52).trimEnd()}…` : normalized;
}

function buildUserContent(message) {
  const text = textValue(message.content).trim();
  const attachments = Array.isArray(message.attachments) ? message.attachments : [];
  if (attachments.length === 0) return text;

  const content = [];
  if (text) content.push({ type: "text", text });
  for (const attachment of attachments) {
    if (attachment?.dataUrl) {
      content.push({ type: "image_url", image_url: { url: attachment.dataUrl } });
    }
  }
  return content.length > 0 ? content : text;
}

function readAssistantText(chunk) {
  if (!chunk || typeof chunk !== "object") return "";
  const choice = chunk.choices?.[0];
  const delta = choice?.delta || {};
  const pieces = [delta.content, choice?.message?.content, chunk.output_text, chunk.text]
    .map(textValue)
    .filter(Boolean);
  return pieces[0] || "";
}

async function fileToDataUrl(file) {
  return await new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(reader.error || new Error("Failed to read file"));
    reader.readAsDataURL(file);
  });
}

function cloneSession(session) {
  return {
    ...session,
    messages: Array.isArray(session.messages) ? session.messages.map((m) => ({ ...m })) : [],
  };
}

function getProviderLabel(connection) {
  return connection?.name || humanize(connection?.provider || connection?.id || "provider");
}

function parseProviderModelsPayload(data) {
  if (Array.isArray(data?.models)) return data.models;
  if (Array.isArray(data?.data)) return data.data;
  if (Array.isArray(data?.results)) return data.results;
  if (Array.isArray(data)) return data;
  return [];
}

function ThinkingIndicator() {
  return (
    <span className="flex items-center gap-2 py-1" role="status" aria-label="Waiting for response">
      <span className="material-symbols-outlined animate-spin text-[20px] text-[var(--chat-accent)]">
        progress_activity
      </span>
      <span className="text-[13px] text-[var(--chat-muted)]">Pensando…</span>
    </span>
  );
}

function emptySession(overrides = {}) {
  const now = new Date().toISOString();
  return {
    id: createId(),
    title: "New chat",
    createdAt: now,
    updatedAt: now,
    messages: [],
    requestModel: "",
    modelLabel: "",
    mode: "provider",
    ...overrides,
  };
}

export default function ChatPageClient({ sessionIdFromRoute = "" } = {}) {
  const { appBase } = useAppShell();
  const router = useRouter();
  const pathname = usePathname();
  const [isHydrated, setIsHydrated] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [sessions, setSessions] = useState([]);
  const [activeSessionId, setActiveSessionId] = useState("");
  const [draft, setDraft] = useState("");
  const [attachments, setAttachments] = useState([]);
  const [isSending, setIsSending] = useState(false);
  const [streamingMessageId, setStreamingMessageId] = useState("");
  const [streamingText, setStreamingText] = useState("");
  const [loadError, setLoadError] = useState("");
  const [loadingData, setLoadingData] = useState(true);

  const [connections, setConnections] = useState([]);
  const [selectedModelId, setSelectedModelId] = useState("");
  const [modelMenuOpen, setModelMenuOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [modelSettingsOpen, setModelSettingsOpen] = useState(false);
  const [enabledModelIds, setEnabledModelIds] = useState(null);
  const [catalogGroups, setCatalogGroups] = useState([]);
  const [currentUserId, setCurrentUserId] = useState(null);
  const [headerMenuOpen, setHeaderMenuOpen] = useState(false);
  const [sessionMenuId, setSessionMenuId] = useState("");
  const [deleteTargetId, setDeleteTargetId] = useState("");
  const [deleting, setDeleting] = useState(false);

  const fileInputRef = useRef(null);
  const abortRef = useRef(null);
  const messagesEndRef = useRef(null);
  const textareaRef = useRef(null);
  const modelMenuRef = useRef(null);
  const headerMenuRef = useRef(null);
  const persistQueueRef = useRef(Promise.resolve());
  const sessionsRef = useRef([]);

  const commitSessions = useCallback((next) => {
    sessionsRef.current = next;
    setSessions(next);
  }, []);

  const openSession = useCallback((sessionId) => {
    if (!sessionId) return;
    setActiveSessionId(sessionId);
    const nextPath = chatSessionPath(sessionId);
    if (pathname !== nextPath) router.push(nextPath);
  }, [pathname, router]);

  useEffect(() => {
    let cancelled = false;

    async function hydrate() {
      try {
        setDraft(globalThis.localStorage.getItem(STORAGE_KEYS.draft) || "");
        setSelectedModelId(globalThis.localStorage.getItem(STORAGE_KEYS.selectedModelId) || "");
        const savedSidebar = globalThis.localStorage.getItem(STORAGE_KEYS.sidebarOpen);
        if (savedSidebar != null) setSidebarOpen(savedSidebar !== "false");
        setActiveSessionId(globalThis.localStorage.getItem(STORAGE_KEYS.activeSessionId) || "");
      } catch {
        // ignore prefs read errors
      }

      try {
        let data = await apiJson("/api/chat/sessions");
        let sessionsList = Array.isArray(data.sessions) ? data.sessions : [];

        const alreadyMigrated = globalThis.localStorage.getItem(STORAGE_KEYS.migrated) === "1";
        const localSessions = safeParse(globalThis.localStorage.getItem(STORAGE_KEYS.sessions), []);
        if (
          !alreadyMigrated
          && sessionsList.length === 0
          && Array.isArray(localSessions)
          && localSessions.length > 0
        ) {
          data = await apiJson("/api/chat/sessions", {
            method: "POST",
            body: JSON.stringify({ import: true, sessions: localSessions }),
          });
          sessionsList = Array.isArray(data.sessions) ? data.sessions : [];
          try {
            globalThis.localStorage.setItem(STORAGE_KEYS.migrated, "1");
            globalThis.localStorage.removeItem(STORAGE_KEYS.sessions);
          } catch {
            // ignore
          }
        } else if (!alreadyMigrated) {
          try {
            globalThis.localStorage.setItem(STORAGE_KEYS.migrated, "1");
            globalThis.localStorage.removeItem(STORAGE_KEYS.sessions);
          } catch {
            // ignore
          }
        }

        if (cancelled) return;

        if (sessionsList.length === 0) {
          const created = await apiJson("/api/chat/sessions", {
            method: "POST",
            body: JSON.stringify(emptySession()),
          });
          sessionsList = [created];
        }

        const hydrated = sessionsList.map((s) => ({
          ...s,
          messages: Array.isArray(s.messages) ? s.messages : [],
        }));
        commitSessions(hydrated);
        if (data.userId) setCurrentUserId(data.userId);
        const preferred = sessionIdFromRoute
          || globalThis.localStorage.getItem(STORAGE_KEYS.activeSessionId)
          || "";
        const active = hydrated.find((s) => s.id === preferred) || hydrated[0];
        setActiveSessionId(active?.id || "");
        if (active?.id) {
          const nextPath = chatSessionPath(active.id);
          if (window.location.pathname !== nextPath) router.replace(nextPath);
        }
      } catch (error) {
        if (!cancelled) {
          setLoadError(textValue(error?.message) || "Failed to load chat history.");
          const fallback = emptySession();
          commitSessions([fallback]);
          setActiveSessionId(fallback.id);
        }
      } finally {
        if (!cancelled) setIsHydrated(true);
      }
    }

    hydrate();
    return () => { cancelled = true; };
    // Load history once; the route id is read from the first render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!isHydrated || !sessionIdFromRoute) return;
    if (sessionsRef.current.some((session) => session.id === sessionIdFromRoute)) {
      setActiveSessionId(sessionIdFromRoute);
    }
  }, [isHydrated, sessionIdFromRoute]);

  useEffect(() => {
    let cancelled = false;

    async function loadData() {
      setLoadingData(true);
      setLoadError("");
      try {
        const providersRes = await fetch("/api/providers", { cache: "no-store" });
        const providersData = await providersRes.json().catch(() => ({}));

        const active = Array.isArray(providersData.connections)
          ? providersData.connections.filter((c) => c?.isActive !== false)
          : [];

        if (cancelled) return;
        setConnections(active);

        if (active.length === 0) {
          setCatalogGroups([]);
          return;
        }

        const providerMap = new Map();
        for (const connection of active) {
          const providerId = connection.provider || connection.id;
          if (!providerMap.has(providerId)) {
            providerMap.set(providerId, {
              providerId,
              providerName: getProviderLabel(connection),
              connections: [],
              staticModels: getModelsByProviderId(providerId),
              liveModels: [],
            });
          }
          providerMap.get(providerId).connections.push(connection);
        }

        const liveResults = await Promise.all(
          active.map(async (connection) => {
            try {
              const response = await fetch(`/api/providers/${connection.id}/models`, { cache: "no-store" });
              const data = await response.json().catch(() => ({}));
              if (!response.ok) return { connection, models: [] };
              return {
                connection,
                models: parseProviderModelsPayload(data),
              };
            } catch {
              return { connection, models: [] };
            }
          }),
        );

        for (const result of liveResults) {
          const providerId = result.connection.provider || result.connection.id;
          const group = providerMap.get(providerId);
          if (!group) continue;
          group.liveModels.push(...result.models);
        }

        const normalized = Array.from(providerMap.values())
          .map((group) => ({
            providerId: group.providerId,
            providerName: group.providerName,
            connections: group.connections,
            models: mergeChatProviderModels({
              connection: group.connections[0],
              staticModels: group.staticModels,
              liveModels: group.liveModels,
            }),
          }))
          .filter((g) => g.models.length > 0)
          .sort((a, b) => a.providerName.localeCompare(b.providerName));

        if (!cancelled) setCatalogGroups(normalized);
      } catch (error) {
        if (!cancelled) {
          setLoadError(textValue(error?.message) || "Failed to load providers.");
          setCatalogGroups([]);
        }
      } finally {
        if (!cancelled) setLoadingData(false);
      }
    }

    loadData();
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (!isHydrated) return;
    try {
      globalThis.localStorage.setItem(STORAGE_KEYS.activeSessionId, activeSessionId);
      globalThis.localStorage.setItem(STORAGE_KEYS.draft, draft);
      globalThis.localStorage.setItem(STORAGE_KEYS.sidebarOpen, String(sidebarOpen));
    } catch {
      // ignore
    }
  }, [isHydrated, activeSessionId, draft, sidebarOpen]);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/chat/model-preferences", { cache: "no-store" })
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (!cancelled && res.ok) {
          setEnabledModelIds(Array.isArray(data.enabledModelIds) ? data.enabledModelIds : null);
        }
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, []);

  const providerGroups = useMemo(
    () => filterChatProviderGroups(catalogGroups, enabledModelIds),
    [catalogGroups, enabledModelIds],
  );

  const allModels = useMemo(
    () => providerGroups.flatMap((group) =>
      group.models.map((model) => ({
        ...model,
        providerName: group.providerName,
        value: model.id,
        label: `${group.providerName} · ${model.name}`,
      })),
    ),
    [providerGroups],
  );

  const selectedModel = useMemo(
    () => allModels.find((m) => m.id === selectedModelId || m.requestModel === selectedModelId) || allModels[0] || null,
    [allModels, selectedModelId],
  );

  useEffect(() => {
    if (!isHydrated) return;
    try {
      globalThis.localStorage.setItem(
        STORAGE_KEYS.selectedModelId,
        selectedModel?.id || selectedModelId || "",
      );
    } catch {
      // ignore
    }
  }, [isHydrated, selectedModel?.id, selectedModelId]);

  const requestModel = selectedModel?.requestModel || "";
  const modelLabel = selectedModel?.name || "Selecionar modelo";
  const modelProviderLabel = selectedModel?.providerName || "";

  useEffect(() => {
    if (!modelMenuOpen) return undefined;
    const onPointerDown = (event) => {
      if (!modelMenuRef.current?.contains(event.target)) {
        setModelMenuOpen(false);
      }
    };
    const onKeyDown = (event) => {
      if (event.key === "Escape") setModelMenuOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [modelMenuOpen]);

  useEffect(() => {
    if (!headerMenuOpen && !sessionMenuId) return undefined;
    const onPointerDown = (event) => {
      if (headerMenuOpen && !headerMenuRef.current?.contains(event.target)) {
        setHeaderMenuOpen(false);
      }
      const target = event.target instanceof Element ? event.target : event.target?.parentElement;
      if (sessionMenuId && !target?.closest("[data-session-menu]")) {
        setSessionMenuId("");
      }
    };
    const onKeyDown = (event) => {
      if (event.key === "Escape") {
        setHeaderMenuOpen(false);
        setSessionMenuId("");
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [headerMenuOpen, sessionMenuId]);

  useEffect(() => {
    // sessions are created during hydrate; keep active id in sync if list changes
    if (!isHydrated || sessions.length === 0) return;
    if (!sessions.some((s) => s.id === activeSessionId)) {
      setActiveSessionId(sessions[0].id);
    }
  }, [isHydrated, sessions, activeSessionId]);

  const currentSession = useMemo(
    () => sessions.find((s) => s.id === activeSessionId) || null,
    [sessions, activeSessionId],
  );
  const currentMessages = currentSession?.messages || [];
  const sessionItems = useMemo(
    () => [...sessions].sort((a, b) => new Date(b.updatedAt) - new Date(a.updatedAt)),
    [sessions],
  );

  const canSend = !isSending && !!requestModel && (draft.trim().length > 0 || attachments.length > 0);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [currentMessages, streamingText]);

  const updateSession = useCallback((sessionId, updater) => {
    commitSessions(sessionsRef.current.map((session) => (
      session.id === sessionId ? updater(cloneSession(session)) : session
    )));
  }, [commitSessions]);

  const saveSessionSnapshot = useCallback((sessionId, snapshot) => {
    const run = async () => {
      try {
        const saved = await persistSession(snapshot);
        if (saved?.id) {
          commitSessions(sessionsRef.current.map((s) => {
            if (s.id !== saved.id) return s;
            if (isStaleChatSessionSave(s, saved)) return s;
            return {
              ...saved,
              messages: Array.isArray(saved.messages) ? saved.messages : [],
            };
          }));
        }
      } catch (error) {
        setLoadError(textValue(error?.message) || "Failed to save chat.");
      }
    };
    const next = persistQueueRef.current.then(run, run);
    persistQueueRef.current = next.catch(() => {});
    return next;
  }, [commitSessions]);

  const createNewChat = async () => {
    try {
      const created = await apiJson("/api/chat/sessions", {
        method: "POST",
        body: JSON.stringify(emptySession({
          requestModel,
          modelLabel,
        })),
      });
      commitSessions([created, ...sessionsRef.current]);
      openSession(created.id);
      setDraft("");
      setAttachments([]);
      setLoadError("");
    } catch (error) {
      setLoadError(textValue(error?.message) || "Failed to create chat.");
    }
  };

  const requestDeleteSession = (sessionId) => {
    if (!sessionId) return;
    setHeaderMenuOpen(false);
    setSessionMenuId("");
    setDeleteTargetId(sessionId);
  };

  const deleteSession = async (sessionId) => {
    if (!sessionId) return;
    setDeleting(true);
    try {
      await apiJson(`/api/chat/sessions/${sessionId}`, { method: "DELETE" });
    } catch (error) {
      setLoadError(textValue(error?.message) || "Failed to delete chat.");
      setDeleting(false);
      return;
    }

    const next = sessionsRef.current.filter((s) => s.id !== sessionId);
    commitSessions(next);
    if (sessionId === activeSessionId) {
      if (next.length === 0) {
        const fresh = emptySession({ requestModel, modelLabel });
        apiJson("/api/chat/sessions", {
          method: "POST",
          body: JSON.stringify(fresh),
        }).then((created) => {
          commitSessions([created]);
          openSession(created.id);
        }).catch((error) => {
          setLoadError(textValue(error?.message) || "Failed to create chat.");
          commitSessions([fresh]);
          openSession(fresh.id);
        });
      } else {
        openSession(next[0].id);
      }
    }
    setDeleteTargetId("");
    setDeleting(false);
  };

  const handleStop = () => {
    abortRef.current?.abort();
  };

  const handleFiles = async (event) => {
    const files = Array.from(event.target.files || []);
    if (fileInputRef.current) fileInputRef.current.value = "";
    if (!files.length) return;
    try {
      const next = [];
      for (const file of files) {
        if (!file.type.startsWith("image/")) continue;
        const dataUrl = await fileToDataUrl(file);
        next.push({
          id: createId(),
          name: file.name,
          type: file.type,
          dataUrl,
        });
      }
      if (next.length) setAttachments((prev) => [...prev, ...next]);
    } catch (error) {
      setLoadError(textValue(error?.message) || "Failed to attach image.");
    }
  };

  const sendMessage = async () => {
    if (!canSend) return;
    const userText = draft.trim();
    let sessionId = activeSessionId;
    let session = sessionsRef.current.find((s) => s.id === sessionId);
    if (!session) {
      try {
        session = await apiJson("/api/chat/sessions", {
          method: "POST",
          body: JSON.stringify(emptySession({ requestModel, modelLabel })),
        });
        sessionId = session.id;
        commitSessions([session, ...sessionsRef.current]);
        openSession(sessionId);
      } catch (error) {
        setLoadError(textValue(error?.message) || "Failed to create chat.");
        return;
      }
    }

    const userMessage = {
      id: createId(),
      role: "user",
      content: userText,
      attachments: attachments.map((a) => ({
        id: a.id,
        name: a.name,
        type: a.type,
        dataUrl: a.dataUrl,
      })),
      createdAt: new Date().toISOString(),
    };
    const assistantMessageId = createId();
    const assistantMessage = {
      id: assistantMessageId,
      role: "assistant",
      content: "",
      createdAt: new Date().toISOString(),
      status: "streaming",
    };

    const nextMessages = [...(session.messages || []), userMessage, assistantMessage];
    const pendingSession = {
      ...session,
      mode: "provider",
      requestModel,
      modelLabel,
      messages: nextMessages,
      updatedAt: new Date().toISOString(),
      title: session.title === "New chat" ? makeSessionTitle(userText) : session.title,
    };
    commitSessions(sessionsRef.current.map((item) => (item.id === sessionId ? pendingSession : item)));
    if (pathname !== chatSessionPath(sessionId)) router.replace(chatSessionPath(sessionId));
    setDraft("");
    setAttachments([]);
    setIsSending(true);
    setStreamingMessageId(assistantMessageId);
    setStreamingText("");
    setLoadError("");
    abortRef.current?.abort();
    abortRef.current = new AbortController();

    // Persist user + assistant stub before streaming tokens
    void saveSessionSnapshot(sessionId, pendingSession);

    const requestMessages = nextMessages
      .filter((m) => !(m.role === "assistant" && m.id === assistantMessageId))
      .map((m) => ({
        role: m.role,
        content: m.role === "user" ? buildUserContent(m) : m.content,
      }));

    const finalizeAndPersist = async (content, status) => {
      const current = sessionsRef.current.find((item) => item.id === sessionId) || pendingSession;
      const snapshot = finalizeAssistantChatSession(current, {
        assistantMessageId,
        content,
        status,
        fallbackTitle: makeSessionTitle(userText),
      });
      updateSession(sessionId, () => snapshot);
      await saveSessionSnapshot(sessionId, snapshot);
    };

    let assistantText = "";

    try {
      const response = await fetch("/api/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "text/event-stream",
        },
        body: JSON.stringify({
          model: requestModel,
          messages: requestMessages,
          stream: true,
        }),
        signal: abortRef.current.signal,
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(textValue(errorData.error || errorData.message || `Request failed (${response.status})`));
      }

      const reader = response.body?.getReader();
      if (!reader) {
        const data = await response.json().catch(() => ({}));
        const fallbackText = textValue(
          data?.choices?.[0]?.message?.content || data?.output_text || data?.error || data?.message || "",
        );
        await finalizeAndPersist(fallbackText, "done");
        return;
      }

      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split(/\r?\n/);
        buffer = lines.pop() || "";

        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed.startsWith("data:")) continue;
          const payload = trimmed.slice(5).trim();
          if (!payload || payload === "[DONE]") continue;
          try {
            const chunk = JSON.parse(payload);
            const text = readAssistantText(chunk);
            if (!text) continue;
            assistantText += text;
            setStreamingText(assistantText);
            updateSession(sessionId, (current) => ({
              ...current,
              messages: current.messages.map((m) => (
                m.id === assistantMessageId
                  ? { ...m, content: assistantText, status: "streaming" }
                  : m
              )),
              updatedAt: new Date().toISOString(),
            }));
          } catch {
            // ignore malformed chunks
          }
        }
      }

      await finalizeAndPersist(assistantText, "done");
    } catch (error) {
      if (error.name !== "AbortError") {
        const errorText = textValue(error?.message || error);
        const content = assistantText
          ? `${assistantText}\n\nError: ${errorText}`
          : `Error: ${errorText}`;
        await finalizeAndPersist(content, "error");
        setLoadError(errorText || "Failed to send message.");
      } else {
        await finalizeAndPersist(assistantText || "(stopped)", "done");
      }
    } finally {
      setIsSending(false);
      setStreamingMessageId("");
      setStreamingText("");
      abortRef.current = null;
    }
  };

  const handleKeyDown = (event) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      if (canSend) sendMessage();
    }
  };

  const handleCopyMessage = async (text) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // ignore
    }
  };

  const canShareChat = !!currentUserId && currentMessages.some((m) => textValue(m.content) && m.status !== "streaming");

  return (
    <div className="flex h-full w-full">
      {/* Sidebar */}
      <aside
        className={cn(
          "flex shrink-0 flex-col border-r border-border bg-surface transition-all duration-200 min-h-full",
          sidebarOpen ? "w-[260px]" : "w-0 overflow-hidden",
        )}
      >
        <div className="border-b border-border px-2 py-2">
          <button
            type="button"
            onClick={createNewChat}
            className="flex w-full items-center gap-2 rounded-none px-3 py-2 text-[13px] font-medium text-text-main transition-colors hover:bg-surface-2"
          >
            <span className="material-symbols-outlined text-[18px]">add</span>
            New Chat
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto custom-scrollbar px-2 py-2">
          <p className="px-3 pb-1.5 text-[11px] font-medium uppercase tracking-wide text-text-muted">
            Conversas
          </p>
          {sessionItems.map((session) => {
            const active = session.id === activeSessionId;
            const isShared = !!session.sharedFromUserId;
            return (
              <div
                key={session.id}
                className={cn(
                  "group relative mb-0.5 flex items-center rounded-none transition-colors",
                  active
                    ? "bg-primary/10 text-text-main"
                    : "text-text-muted hover:bg-surface-2 hover:text-text-main",
                )}
              >
                {active && (
                  <span className="absolute inset-y-0 left-0 w-[3px] bg-primary" />
                )}
                <button
                  type="button"
                  className="min-w-0 flex-1 px-3 py-2 text-left"
                  onClick={() => openSession(session.id)}
                >
                  <span className="block truncate text-[13px] font-medium leading-snug">
                    {isShared ? "↗ " : ""}
                    {session.title || "New chat"}
                  </span>
                </button>
                <div className="relative mr-1" data-session-menu="">
                  <button
                    type="button"
                    className={cn(
                      "p-1 text-text-muted hover:text-text-main",
                      sessionMenuId === session.id ? "opacity-100" : "opacity-0 group-hover:opacity-100",
                    )}
                    onClick={(event) => {
                      event.stopPropagation();
                      setSessionMenuId((current) => (current === session.id ? "" : session.id));
                    }}
                    aria-label="Menu da conversa"
                    aria-expanded={sessionMenuId === session.id}
                  >
                    <span className="material-symbols-outlined text-[16px]">more_horiz</span>
                  </button>
                  {sessionMenuId === session.id && (
                    <div className="absolute right-0 top-full z-20 mt-1 min-w-[160px] border border-border bg-surface py-1 shadow-sm">
                      <button
                        type="button"
                        className="flex w-full items-center gap-2 px-3 py-2 text-left text-[13px] text-red-600 hover:bg-surface-2"
                        onClick={(event) => {
                          event.stopPropagation();
                          requestDeleteSession(session.id);
                        }}
                      >
                        <span className="material-symbols-outlined text-[16px]">delete</span>
                        Excluir conversa
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </nav>

      </aside>

      {/* Main */}
      <div className="relative flex min-w-0 flex-1 flex-col bg-bg">
        <header className="flex shrink-0 items-center gap-3 border-b border-border px-3 py-3 sm:px-5">
          <button
            type="button"
            className="rounded-lg p-2 text-text-muted hover:bg-surface-2 hover:text-text-main"
            onClick={() => setSidebarOpen((v) => !v)}
            aria-label="Toggle sidebar"
          >
            <span className="material-symbols-outlined text-[22px]">
              {sidebarOpen ? "left_panel_close" : "menu"}
            </span>
          </button>

          <div className="min-w-0 flex-1">
            <h2 className="truncate text-[15px] font-medium tracking-tight text-text-main">
              {currentSession?.title || "Nova conversa"}
            </h2>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              className="grid size-9 place-items-center rounded-md border border-border text-[var(--chat-text)] transition-colors hover:bg-surface-2"
              onClick={() => setModelSettingsOpen(true)}
              aria-label="Configurar modelos"
              title="Modelos disponíveis"
            >
              <span className="material-symbols-outlined text-[18px]">tune</span>
            </button>
            {currentUserId && (
              <button
                type="button"
                disabled={!canShareChat}
                onClick={async () => {
                  if (!canShareChat || !currentSession) return;
                  await persistQueueRef.current;
                  const latest = sessionsRef.current.find((item) => item.id === currentSession.id) || currentSession;
                  await saveSessionSnapshot(latest.id, latest);
                  setShareOpen(true);
                }}
                className={cn(
                  "h-9 rounded-md border border-border px-3 text-[13px] font-medium transition-colors",
                  canShareChat
                    ? "text-[var(--chat-text)] hover:bg-[var(--chat-sidebar)]"
                    : "cursor-not-allowed text-[var(--chat-muted)] opacity-50",
                )}
              >
                Compartilhar
              </button>
            )}
            <div className="relative" ref={headerMenuRef}>
              <button
                type="button"
                className="grid size-9 place-items-center rounded-md border border-border text-[var(--chat-text)] transition-colors hover:bg-surface-2 aria-expanded:bg-surface-2 disabled:opacity-50"
                onClick={() => setHeaderMenuOpen((open) => !open)}
                aria-label="Menu da conversa"
                aria-expanded={headerMenuOpen}
                disabled={!currentSession?.id}
              >
                <svg aria-hidden="true" width="18" height="18" viewBox="0 0 18 18" fill="currentColor">
                  <circle cx="9" cy="4" r="1.5" />
                  <circle cx="9" cy="9" r="1.5" />
                  <circle cx="9" cy="14" r="1.5" />
                </svg>
              </button>
              {headerMenuOpen && currentSession?.id && (
                <div className="absolute right-0 top-full z-20 mt-1 min-w-[180px] border border-border bg-surface py-1 shadow-sm">
                  <button
                    type="button"
                    className="flex w-full items-center gap-2 px-3 py-2 text-left text-[13px] text-red-600 hover:bg-surface-2"
                    onClick={() => requestDeleteSession(currentSession.id)}
                  >
                    <span className="material-symbols-outlined text-[16px]">delete</span>
                    Excluir conversa
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        {(loadError || (!loadingData && connections.length === 0)) && (
          <div className="mx-4 mb-2 rounded-xl bg-amber-500/10 px-4 py-2 text-sm text-amber-800 dark:text-amber-300 sm:mx-6">
            {loadError || "No active providers. Connect one in the dashboard to chat."}
            {!loadError && connections.length === 0 && (
              <Link href={appBase === "/dashboard" ? "/dashboard/providers" : "/workspace/providers"} className="ml-2 underline">
                Open providers
              </Link>
            )}
          </div>
        )}

        {/* Messages */}
        <div className="flex-1 overflow-y-auto">
          {currentSession?.sharedFromUserId && (
            <div className="mx-auto max-w-[720px] px-4 pt-2 text-[13px] text-[var(--chat-muted)] sm:px-6">
              Compartilhado por{" "}
              <span className="font-medium text-[var(--chat-text)]">
                {currentSession.sharedFromName || currentSession.sharedFromEmail || "um usuário"}
              </span>
              {currentSession.sharedNote ? ` — ${currentSession.sharedNote}` : ""}. Você pode continuar.
            </div>
          )}

          {currentMessages.length === 0 ? (
            <div className="mx-auto flex h-full max-w-[720px] flex-col items-center justify-center gap-3 px-6 pb-24 text-center">
              <h1 className="text-3xl font-normal tracking-tight text-[var(--chat-text)]">
                Como posso ajudar?
              </h1>
              <p className="max-w-md text-[14px] text-[var(--chat-muted)]">
                {requestModel
                  ? "Escreva sua mensagem para começar."
                  : "Selecione um modelo abaixo para começar."}
              </p>
            </div>
          ) : (
            <div className="mx-auto flex w-full max-w-[720px] flex-col gap-8 px-4 pb-36 pt-4 sm:px-6">
              {currentMessages.map((message) => {
                const isUser = message.role === "user";
                const isStreaming = !isUser && message.id === streamingMessageId && message.status === "streaming";
                const content = textValue(message.content) || (isStreaming ? streamingText : "");
                const canShareMsg = !!currentUserId && !isStreaming && !!content;

                if (isUser) {
                  return (
                    <div key={message.id} className="group/msg flex w-full justify-end">
                      <div className="relative max-w-[85%]">
                        {Array.isArray(message.attachments) && message.attachments.length > 0 && (
                          <div className="mb-2 flex flex-wrap justify-end gap-2">
                            {message.attachments.map((att) => (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img
                                key={att.id}
                                src={att.dataUrl}
                                alt={att.name || "attachment"}
                                className="max-h-40 rounded-2xl border border-[var(--chat-border)]"
                              />
                            ))}
                          </div>
                        )}
                        <div className="rounded-[22px] bg-[var(--chat-user-bubble)] px-4 py-2.5 text-[15px] leading-relaxed whitespace-pre-wrap text-[var(--chat-text)]">
                          {content}
                        </div>
                        {canShareMsg && (
                          <div className="mt-1.5 flex justify-end gap-0.5 opacity-0 transition-opacity group-hover/msg:opacity-100">
                            <button
                              type="button"
                              title="Copiar"
                              className="rounded-lg p-1.5 text-[var(--chat-muted)] hover:bg-[var(--chat-sidebar)] hover:text-[var(--chat-text)]"
                              onClick={() => handleCopyMessage(content)}
                            >
                              <span className="material-symbols-outlined text-[16px]">content_copy</span>
                            </button>
                            <button
                              type="button"
                              title="Compartilhar"
                              className="rounded-lg p-1.5 text-[var(--chat-muted)] hover:bg-[var(--chat-sidebar)] hover:text-[var(--chat-text)]"
                              onClick={() => setShareOpen(true)}
                            >
                              <span className="material-symbols-outlined text-[16px]">ios_share</span>
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                }

                return (
                  <div key={message.id} className="group/msg w-full">
                    <div
                      className={cn(
                        "max-w-none text-[var(--chat-text)]",
                        message.status === "error" && "text-red-600 dark:text-red-300",
                      )}
                    >
                      {Array.isArray(message.attachments) && message.attachments.length > 0 && (
                        <div className="mb-3 flex flex-wrap gap-2">
                          {message.attachments.map((att) => (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              key={att.id}
                              src={att.dataUrl}
                              alt={att.name || "attachment"}
                              className="max-h-40 rounded-2xl border border-[var(--chat-border)]"
                            />
                          ))}
                        </div>
                      )}
                      {content ? <MarkdownMessage content={content} /> : null}
                      {!content && isStreaming ? <ThinkingIndicator /> : null}
                      {isStreaming && content ? (
                        <span className="ml-0.5 inline-block animate-pulse text-[var(--chat-accent)]">▍</span>
                      ) : null}
                    </div>
                    {!isStreaming && content && (
                      <div className="mt-2 flex items-center gap-0.5 opacity-0 transition-opacity group-hover/msg:opacity-100">
                        <button
                          type="button"
                          title="Copiar"
                          className="rounded-lg p-1.5 text-[var(--chat-muted)] hover:bg-[var(--chat-sidebar)] hover:text-[var(--chat-text)]"
                          onClick={() => handleCopyMessage(content)}
                        >
                          <span className="material-symbols-outlined text-[17px]">content_copy</span>
                        </button>
                        {canShareMsg && (
                          <button
                            type="button"
                            title="Compartilhar"
                            className="rounded-lg p-1.5 text-[var(--chat-muted)] hover:bg-[var(--chat-sidebar)] hover:text-[var(--chat-text)]"
                            onClick={() => setShareOpen(true)}
                          >
                            <span className="material-symbols-outlined text-[17px]">ios_share</span>
                          </button>
                        )}
                        {isSending && message.id === streamingMessageId ? null : (
                          <span className="material-symbols-outlined ml-1 text-[14px] text-[var(--chat-accent)] opacity-80">
                            auto_awesome
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
              <div ref={messagesEndRef} />
            </div>
          )}
        </div>

        {/* Floating composer */}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-[var(--chat-bg)] via-[var(--chat-bg)] to-transparent pt-10 pb-4 sm:pb-5">
          <div className="pointer-events-auto mx-auto w-full max-w-[720px] px-3 sm:px-6">
            {attachments.length > 0 && (
              <div className="mb-2 flex flex-wrap gap-2 px-2">
                {attachments.map((att) => (
                  <div key={att.id} className="relative">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={att.dataUrl}
                      alt={att.name}
                      className="h-14 w-14 rounded-xl object-cover border border-[var(--chat-border)]"
                    />
                    <button
                      type="button"
                      className="absolute -right-1.5 -top-1.5 rounded-full bg-[var(--chat-bg)] border border-[var(--chat-border)] p-0.5"
                      onClick={() => setAttachments((prev) => prev.filter((a) => a.id !== att.id))}
                    >
                      <span className="material-symbols-outlined text-[14px]">close</span>
                    </button>
                  </div>
                ))}
              </div>
            )}
            <div className="flex items-center gap-2 rounded-2xl border border-border bg-surface px-2 py-1.5 shadow-sm focus-within:border-primary/40 focus-within:ring-2 focus-within:ring-primary/20">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                multiple
                className="hidden"
                onChange={handleFiles}
              />
              <button
                type="button"
                className="grid size-10 shrink-0 place-items-center rounded-full text-[var(--chat-muted)] hover:bg-[var(--chat-sidebar)] hover:text-[var(--chat-text)]"
                onClick={() => fileInputRef.current?.click()}
                aria-label="Anexar imagem"
              >
                <span className="material-symbols-outlined text-[22px]">add</span>
              </button>
              <textarea
                ref={textareaRef}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={handleKeyDown}
                rows={1}
                placeholder={requestModel ? "Escreva uma mensagem..." : "Selecione um modelo primeiro…"}
                className="max-h-36 min-h-11 min-w-0 flex-1 resize-none rounded-none border-0 bg-transparent px-0 py-2.5 text-[15px] leading-6 text-[var(--chat-text)] shadow-none outline-none placeholder:text-[var(--chat-muted)] focus:bg-transparent focus:shadow-none focus:ring-0"
              />
              {isSending ? (
                <button
                  type="button"
                  onClick={handleStop}
                  className="grid size-10 shrink-0 place-items-center rounded-full bg-[var(--chat-text)] text-[var(--chat-bg)] hover:opacity-90"
                  aria-label="Parar"
                >
                  <span className="material-symbols-outlined text-[20px]">stop</span>
                </button>
              ) : (
                <button
                  type="button"
                  disabled={!canSend}
                  onClick={sendMessage}
                  className={cn(
                    "grid size-10 shrink-0 place-items-center rounded-full transition-colors",
                    canSend
                      ? "bg-primary text-[#080b04] hover:brightness-110"
                      : "bg-[var(--chat-sidebar)] text-[var(--chat-muted)]",
                  )}
                  aria-label="Enviar"
                >
                  <span className="material-symbols-outlined text-[20px]">arrow_upward</span>
                </button>
              )}
            </div>
            <div className="relative mt-2 flex items-center justify-between gap-3 px-1" ref={modelMenuRef}>
              <button
                type="button"
                disabled={loadingData || allModels.length === 0}
                onClick={() => setModelMenuOpen((open) => !open)}
                className={cn(
                  "inline-flex max-w-[70%] items-center gap-1 rounded-lg px-2 py-1 text-[13px] transition-colors",
                  "text-[var(--chat-muted)] hover:bg-[var(--chat-sidebar)] hover:text-[var(--chat-text)]",
                  "disabled:cursor-not-allowed disabled:opacity-50",
                )}
                aria-haspopup="listbox"
                aria-expanded={modelMenuOpen}
              >
                <span className="truncate font-medium">
                  {loadingData ? "Carregando…" : modelLabel}
                </span>
                {modelProviderLabel ? (
                  <span className="hidden truncate text-[12px] opacity-70 sm:inline">
                    · {modelProviderLabel}
                  </span>
                ) : null}
                <span className="material-symbols-outlined text-[18px] opacity-70">
                  {modelMenuOpen ? "expand_less" : "expand_more"}
                </span>
              </button>

              {modelMenuOpen && (
                <div
                  role="listbox"
                  className="absolute bottom-full left-0 z-30 mb-2 max-h-80 w-[min(100%,360px)] overflow-y-auto border border-border bg-surface py-1 shadow-lg"
                >
                  {providerGroups.map((group) => (
                    <div key={group.providerId} className="py-1">
                      <div className="px-3 pb-1 pt-1.5 text-[11px] font-medium uppercase tracking-wide text-text-muted">
                        {group.providerName}
                      </div>
                      {group.models.map((model) => {
                        const isActive = (selectedModel?.id || "") === model.id;
                        return (
                          <button
                            key={`${group.providerId}:${model.id}`}
                            type="button"
                            role="option"
                            aria-selected={isActive}
                            onClick={() => {
                              setSelectedModelId(model.id);
                              setModelMenuOpen(false);
                            }}
                            className={cn(
                              "flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-[13px] transition-colors",
                              isActive
                                ? "bg-primary/10 text-text-main"
                                : "text-text-main hover:bg-surface-2",
                            )}
                          >
                            <span className="truncate">{model.name}</span>
                            {isActive ? (
                              <span className="material-symbols-outlined text-[16px] text-[var(--chat-accent)]">
                                check
                              </span>
                            ) : null}
                          </button>
                        );
                      })}
                    </div>
                  ))}
                  {providerGroups.length === 0 && (
                    <div className="px-3 py-3 text-[13px] text-[var(--chat-muted)]">
                      Nenhum modelo disponível.
                    </div>
                  )}
                </div>
              )}

              <span className="truncate text-[11px] text-[var(--chat-muted)]">
                Frani AI Gateway pode cometer erros.
              </span>
            </div>
          </div>
        </div>
      </div>

      <ChatModelSettingsModal
        key={modelSettingsOpen ? "model-settings-open" : "model-settings-closed"}
        isOpen={modelSettingsOpen}
        onClose={() => setModelSettingsOpen(false)}
        providerGroups={catalogGroups}
        enabledModelIds={enabledModelIds}
        onSaved={(ids) => setEnabledModelIds(ids)}
      />

      <ShareMessageModal
        key={shareOpen ? activeSessionId : "share-closed"}
        isOpen={shareOpen}
        onClose={() => setShareOpen(false)}
        sessionId={activeSessionId}
      />

      <ConfirmModal
        isOpen={!!deleteTargetId}
        onClose={() => !deleting && setDeleteTargetId("")}
        onConfirm={() => deleteSession(deleteTargetId)}
        title="Excluir conversa"
        message="Esta conversa e todas as mensagens serão excluídas do banco de dados."
        confirmText="Excluir"
        cancelText="Cancelar"
        variant="danger"
        loading={deleting}
      />
    </div>
  );
}
