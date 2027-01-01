"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import MarkdownMessage from "@/app/chat/MarkdownMessage";
import BrandLogo from "@/shared/components/BrandLogo";
import LanguageSwitcher from "@/shared/components/LanguageSwitcher";

export default function ShareChatView({ token }) {
  const [messages, setMessages] = useState([]);
  const [sharedBy, setSharedBy] = useState({ name: "", email: "" });
  const [createdAt, setCreatedAt] = useState("");
  const [expiresAt, setExpiresAt] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  const formatShareDate = (value) => {
    const time = Date.parse(value);
    if (!Number.isFinite(time)) return "";
    return new Date(time).toLocaleString("pt-BR");
  };

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/share/${encodeURIComponent(token)}`, { cache: "no-store" })
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || "Não foi possível abrir este chat");
        if (!cancelled) {
          setMessages(Array.isArray(data.messages) ? data.messages : []);
          setSharedBy({
            name: typeof data.sharedBy?.name === "string" ? data.sharedBy.name : "",
            email: typeof data.sharedBy?.email === "string" ? data.sharedBy.email : "",
          });
          setCreatedAt(typeof data.createdAt === "string" ? data.createdAt : "");
          setExpiresAt(typeof data.expiresAt === "string" ? data.expiresAt : "");
        }
      })
      .catch((err) => {
        if (!cancelled) setError(err.message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  return (
    <div className="chat-claude flex min-h-dvh flex-col bg-bg text-text-main">
      <header className="relative flex w-full items-center justify-between gap-3 border-b border-border-subtle bg-surface px-4 py-3 sm:px-10">
        <Link href="/" aria-label="Frani IA" className="min-w-0">
          <BrandLogo height={30} priority className="max-w-full" imgClassName="max-w-full" />
        </Link>
        <LanguageSwitcher className="shrink-0 text-sm" />
      </header>

      <div className="border-b border-border-subtle bg-surface px-4 py-3 sm:px-10">
        <div className="mx-auto flex w-full max-w-[720px] flex-col gap-1">
          <p className="text-[13px] text-text-main">
            Compartilhado por{" "}
            <span className="font-medium">{sharedBy.name || "um usuário"}</span>
            {sharedBy.email ? (
              <span className="text-text-muted"> · {sharedBy.email}</span>
            ) : null}
          </p>
          <p className="text-[12px] text-text-muted">Somente para visualização.</p>
          {createdAt ? (
            <p className="text-[12px] text-text-muted">
              Compartilhado em {formatShareDate(createdAt)}
            </p>
          ) : null}
          {expiresAt ? (
            <p className="text-[12px] text-text-muted">
              Expira em {formatShareDate(expiresAt)}
            </p>
          ) : null}
        </div>
      </div>

      <div className="mx-auto flex w-full max-w-[720px] flex-1 flex-col px-4 py-8">
        {loading ? (
          <p className="text-sm text-text-muted">Carregando…</p>
        ) : error ? (
          <p className="text-sm text-text-muted">{error}</p>
        ) : messages.length === 0 ? (
          <p className="text-sm text-text-muted">Este chat não tem mensagens.</p>
        ) : (
          <div className="flex flex-col gap-6">
            {messages.map((message) => {
              const isUser = message.role === "user";
              if (isUser) {
                return (
                  <div key={message.id} className="flex w-full justify-end">
                    <div className="max-w-[85%]">
                      {Array.isArray(message.attachments) && message.attachments.length > 0 && (
                        <div className="mb-2 flex flex-wrap justify-end gap-2">
                          {message.attachments.map((att, index) => (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              key={`${message.id}-${index}`}
                              src={att.dataUrl}
                              alt={att.name || "imagem"}
                              className="max-h-40 border border-border"
                            />
                          ))}
                        </div>
                      )}
                      <div className="bg-surface-2 px-4 py-2.5 text-[13px] leading-relaxed whitespace-pre-wrap">
                        {message.content}
                      </div>
                    </div>
                  </div>
                );
              }
              return (
                <div key={message.id} className="w-full">
                  {Array.isArray(message.attachments) && message.attachments.length > 0 && (
                    <div className="mb-3 flex flex-wrap gap-2">
                      {message.attachments.map((att, index) => (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          key={`${message.id}-${index}`}
                          src={att.dataUrl}
                          alt={att.name || "imagem"}
                          className="max-h-40 border border-border"
                        />
                      ))}
                    </div>
                  )}
                  {message.content ? <MarkdownMessage content={message.content} /> : null}
                </div>
              );
            })}
          </div>
        )}
      </div>

      <footer className="border-t border-border-subtle bg-surface px-4 py-4 text-center text-[13px] text-text-muted sm:px-10">
        Esta conversa é uma tecnologia da Frani AI.
      </footer>
    </div>
  );
}
