"use client";

import { useMemo, useState } from "react";
import PropTypes from "prop-types";
import { Button, Modal } from "@/shared/components";

export default function ChatModelSettingsModal({
  isOpen,
  onClose,
  providerGroups,
  enabledModelIds,
  onSaved,
}) {
  const allIds = useMemo(
    () => (providerGroups || []).flatMap((group) => (group.models || []).map((model) => model.id)),
    [providerGroups],
  );
  const [selected, setSelected] = useState(
    () => new Set(Array.isArray(enabledModelIds) ? enabledModelIds : allIds),
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const toggle = (modelId) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(modelId)) next.delete(modelId);
      else next.add(modelId);
      return next;
    });
  };

  const save = async () => {
    const enabled = allIds.filter((id) => selected.has(id));
    if (enabled.length === 0) {
      setError("Escolha pelo menos um modelo.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      const res = await fetch("/api/chat/model-preferences", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ enabledModelIds: enabled }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Falha ao salvar os modelos");
      onSaved?.(Array.isArray(data.enabledModelIds) ? data.enabledModelIds : enabled);
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Modelos disponíveis" size="md">
      <div className="flex flex-col gap-3 p-1">
        <p className="text-xs text-text-muted">
          Escolha quais modelos ficam disponíveis nas conversas. Os demais deixam de aparecer no seletor.
        </p>

        <div className="flex gap-2">
          <button
            type="button"
            className="border border-border px-2 py-1 text-[12px] text-text-main hover:bg-surface-2"
            onClick={() => setSelected(new Set(allIds))}
          >
            Marcar todos
          </button>
          <button
            type="button"
            className="border border-border px-2 py-1 text-[12px] text-text-main hover:bg-surface-2"
            onClick={() => setSelected(new Set())}
          >
            Desmarcar todos
          </button>
        </div>

        <div className="max-h-80 overflow-y-auto border border-border">
          {(providerGroups || []).map((group) => (
            <div key={group.providerId} className="border-b border-border last:border-b-0">
              <div className="bg-surface-2 px-3 py-1.5 text-[11px] font-medium uppercase tracking-wide text-text-muted">
                {group.providerName}
              </div>
              {(group.models || []).map((model) => (
                <label
                  key={model.id}
                  className="flex cursor-pointer items-center gap-2 px-3 py-2 text-[13px] text-text-main hover:bg-surface-2"
                >
                  <input
                    type="checkbox"
                    checked={selected.has(model.id)}
                    onChange={() => toggle(model.id)}
                  />
                  <span className="truncate">{model.name}</span>
                </label>
              ))}
            </div>
          ))}
          {allIds.length === 0 && (
            <p className="px-3 py-4 text-[13px] text-text-muted">Nenhum modelo carregado.</p>
          )}
        </div>

        {error ? <p className="text-sm text-red-600">{error}</p> : null}

        <div className="flex justify-end gap-2 pt-1">
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="button" variant="primary" loading={saving} onClick={save}>
            Salvar
          </Button>
        </div>
      </div>
    </Modal>
  );
}

ChatModelSettingsModal.propTypes = {
  isOpen: PropTypes.bool,
  onClose: PropTypes.func,
  providerGroups: PropTypes.array,
  enabledModelIds: PropTypes.array,
  onSaved: PropTypes.func,
};
