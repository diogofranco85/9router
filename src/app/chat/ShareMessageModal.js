"use client";

import { toast } from "@/store/notificationStore";
import { useState } from "react";
import PropTypes from "prop-types";
import { Button, Modal } from "@/shared/components";

const EXPIRY_OPTIONS = [
  { id: "1h", label: "1 hora" },
  { id: "4h", label: "4 horas" },
  { id: "2d", label: "2 dias" },
  { id: "7d", label: "7 dias" },
  { id: "15d", label: "15 dias" },
  { id: "30d", label: "30 dias" },
];

export default function ShareMessageModal({
  isOpen,
  onClose,
  sessionId,
  onShared,
}) {
  const [visibility, setVisibility] = useState("public");
  const [ttl, setTtl] = useState("1h");
  const [saving, setSaving] = useState(false);
  const [shareUrl, setShareUrl] = useState("");
  const [expiresAt, setExpiresAt] = useState("");

  const handleShare = async (e) => {
    e.preventDefault();
    if (!sessionId) return;
    setSaving(true);
    try {
      const res = await fetch("/api/chat/share-link", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sourceSessionId: sessionId,
          visibility,
          ttl: visibility === "expiring" ? ttl : undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Falha ao gerar o link");
      const url = `${window.location.origin}${data.path}`;
      setShareUrl(url);
      setExpiresAt(data.expiresAt || "");
      onShared?.(data);
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSaving(false);
    }
  };

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      toast.success("Link copiado");
    } catch {
      toast.error("Não foi possível copiar o link");
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Compartilhar chat" size="md">
      <form onSubmit={handleShare} className="flex flex-col gap-3 p-1">
        <p className="text-xs text-text-muted">
          Gera um link com as mensagens deste chat até agora. Quem abrir o link vê só a conversa.
        </p>

        {!shareUrl ? (
          <>
            <label className="flex items-start gap-2 text-sm text-text-main">
              <input
                type="radio"
                name="share-visibility"
                className="mt-1"
                checked={visibility === "public"}
                onChange={() => setVisibility("public")}
              />
              <span>
                <span className="font-medium">Público</span>
                <span className="block text-xs text-text-muted">O link não expira.</span>
              </span>
            </label>
            <label className="flex items-start gap-2 text-sm text-text-main">
              <input
                type="radio"
                name="share-visibility"
                className="mt-1"
                checked={visibility === "expiring"}
                onChange={() => setVisibility("expiring")}
              />
              <span>
                <span className="font-medium">Link com expiração</span>
                <span className="block text-xs text-text-muted">O link deixa de funcionar depois do prazo.</span>
              </span>
            </label>
            {visibility === "expiring" && (
              <select
                className="rounded-none border border-border bg-surface px-3 py-2 text-sm"
                value={ttl}
                onChange={(e) => setTtl(e.target.value)}
              >
                {EXPIRY_OPTIONS.map((option) => (
                  <option key={option.id} value={option.id}>{option.label}</option>
                ))}
              </select>
            )}
          </>
        ) : (
          <div className="flex flex-col gap-2">
            <label className="text-sm font-medium">Link para enviar</label>
            <input
              readOnly
              value={shareUrl}
              className="w-full rounded-none border border-border bg-surface px-3 py-2 text-sm"
            />
            {expiresAt ? (
              <p className="text-xs text-text-muted">
                Expira em {new Date(expiresAt).toLocaleString("pt-BR")}
              </p>
            ) : (
              <p className="text-xs text-text-muted">Este link é público e não expira.</p>
            )}
          </div>
        )}

        <div className="flex justify-end gap-2 pt-1">
          <Button type="button" variant="ghost" onClick={onClose}>
            Fechar
          </Button>
          {!shareUrl ? (
            <Button type="submit" variant="primary" loading={saving} icon="ios_share">
              Gerar link
            </Button>
          ) : (
            <Button type="button" variant="primary" icon="content_copy" onClick={copyLink}>
              Copiar link
            </Button>
          )}
        </div>
      </form>
    </Modal>
  );
}

ShareMessageModal.propTypes = {
  isOpen: PropTypes.bool,
  onClose: PropTypes.func,
  sessionId: PropTypes.string,
  onShared: PropTypes.func,
};
