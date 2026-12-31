"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Card, Button, Input, Toggle, Modal } from "@/shared/components";
import BrandLogo from "@/shared/components/BrandLogo";
import { ConfirmModal } from "@/shared/components/Modal";

async function logout() {
  try {
    const { logoutAndRedirect } = await import("@/shared/utils/logoutClient");
    await logoutAndRedirect();
  } catch {
    window.location.assign("/login");
  }
}

function Field({ label, value }) {
  return (
    <div className="rounded-lg border border-border-subtle bg-sidebar/40 px-3 py-2">
      <p className="text-[11px] uppercase tracking-wide text-text-muted">{label}</p>
      <p className="mt-1 break-all text-sm font-medium text-text-main">{value || "—"}</p>
    </div>
  );
}

export default function AccountPageClient() {
  const [status, setStatus] = useState(null);
  const [keys, setKeys] = useState([]);
  const [error, setError] = useState("");
  const [showAddKey, setShowAddKey] = useState(false);
  const [newKeyName, setNewKeyName] = useState("");
  const [createdKey, setCreatedKey] = useState(null);
  const [visibleKeys, setVisibleKeys] = useState(new Set());
  const [confirmState, setConfirmState] = useState(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      const [statusRes, keysRes] = await Promise.all([
        fetch("/api/auth/status", { cache: "no-store" }),
        fetch("/api/keys", { cache: "no-store" }),
      ]);
      if (statusRes.ok) setStatus(await statusRes.json());
      if (keysRes.ok) {
        const data = await keysRes.json();
        setKeys(data.keys || []);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [statusRes, keysRes] = await Promise.all([
          fetch("/api/auth/status", { cache: "no-store" }),
          fetch("/api/keys", { cache: "no-store" }),
        ]);
        if (cancelled) return;
        if (statusRes.ok) setStatus(await statusRes.json());
        if (keysRes.ok) {
          const data = await keysRes.json();
          if (!cancelled) setKeys(data.keys || []);
        }
      } catch (err) {
        if (!cancelled) setError(err.message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const handleCreateKey = async (e) => {
    e.preventDefault();
    setError("");
    try {
      const res = await fetch("/api/keys", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: newKeyName }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to create key");
      setShowAddKey(false);
      setNewKeyName("");
      setCreatedKey(data);
      await load();
    } catch (err) {
      setError(err.message);
    }
  };

  const handleToggleKey = async (id, isActive) => {
    try {
      const res = await fetch(`/api/keys/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isActive }),
      });
      if (res.ok) {
        setKeys((prev) => prev.map((k) => (k.id === id ? { ...k, isActive } : k)));
      }
    } catch (err) {
      setError(err.message);
    }
  };

  const maskKey = (fullKey) => {
    if (!fullKey || fullKey.length <= 10) return fullKey || "";
    return fullKey.slice(0, 6) + "•".repeat(fullKey.length - 10) + fullKey.slice(-4);
  };

  if (loading) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-bg">
        <div className="inline-block h-8 w-8 animate-spin rounded-full border-b-2 border-primary" />
      </div>
    );
  }

  const canCreateKeys = !status?.userId || status?.permissions?.api !== false;
  const showDashboard = status?.permissions?.dashboard !== false || status?.isLegacyAdmin;
  const showChat = status?.permissions?.chat !== false || status?.isLegacyAdmin;
  const email = status?.oidcEmail || status?.email || "";
  const name = status?.oidcName || status?.displayName || "";

  return (
    <div className="min-h-dvh bg-bg">
      <header className="flex items-center justify-between gap-3 border-b border-border-subtle px-4 py-3">
        <div className="flex items-center gap-3">
          <Link
            href={showDashboard ? "/dashboard" : showChat ? "/chat" : "/account"}
            className="inline-flex items-center"
            aria-label="Frani IA"
          >
            <BrandLogo height={28} className="max-w-[140px]" imgClassName="max-w-full" />
          </Link>
          <span className="hidden border-l border-border pl-3 text-sm text-text-muted sm:inline">Contas</span>
        </div>
        <div className="flex items-center gap-1">
          {showChat && (
            <Link
              href="/chat"
              aria-label="Chat"
              className="inline-flex items-center gap-1.5 rounded-[10px] px-3 py-2 text-sm text-text-muted transition hover:bg-surface-2 hover:text-text-main"
            >
              <span className="material-symbols-outlined text-[18px]">forum</span>
              <span className="hidden sm:inline">Chat</span>
            </Link>
          )}
          {showDashboard && (
            <Link
              href="/dashboard"
              aria-label="Dashboard"
              className="inline-flex items-center gap-1.5 rounded-[10px] px-3 py-2 text-sm text-text-muted transition hover:bg-surface-2 hover:text-text-main"
            >
              <span className="material-symbols-outlined text-[18px]">dashboard</span>
              <span className="hidden sm:inline">Dashboard</span>
            </Link>
          )}
          <button
            type="button"
            onClick={logout}
            className="inline-flex items-center gap-1.5 rounded-[10px] px-3 py-2 text-sm text-text-muted transition hover:bg-red-500/10 hover:text-red-500"
            title="Sair"
          >
            <span className="material-symbols-outlined text-[18px]">logout</span>
            <span className="hidden sm:inline">Sair</span>
          </button>
        </div>
      </header>

      <main className="account-content mx-auto flex max-w-3xl flex-col gap-6 p-6">
        <div className="account-heading hidden items-center gap-3">
          <span aria-hidden="true" className="material-symbols-outlined grid size-12 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">person</span>
          <div className="min-w-0">
            <h1 className="text-2xl font-semibold">Minha conta</h1>
            {(name || email) && <p className="truncate text-sm text-text-muted">{name || email}</p>}
          </div>
        </div>
        {error && (
          <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-600 dark:text-red-400">
            {error}
          </div>
        )}

        <Card className="account-details">
          <h2 className="mb-1 text-lg font-semibold">Identidade</h2>
          <p className="mb-4 text-sm text-text-muted">
            O e-mail é o da conta criada no Bifrost. A senha e o cadastro ficam no portal.
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="E-mail Bifrost" value={email} />
            <Field label="Nome" value={name} />
            <Field label="Origem" value={status?.bifrostOnly || status?.oidcLogin ? "Bifrost" : status?.loginMethod} />
            <Field label="ID local" value={status?.userId} />
          </div>
        </Card>

        <Card className="account-details">
          <h2 className="mb-1 text-lg font-semibold">Tenant</h2>
          <p className="mb-4 text-sm text-text-muted">
            Cada conta ganha um tenant próprio, gerado no cadastro. Providers, chaves e uso ficam neste espaço.
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Organização Bifrost" value={status?.orgSlug} />
            <Field label="Slug do tenant" value={status?.tenantSlug} />
            <Field label="ID do tenant" value={status?.tenantId} />
          </div>
          {!status?.tenantId && !status?.tenantSlug && (
            <p className="mt-3 text-sm text-text-muted">
              O tenant aparece aqui depois do login.
            </p>
          )}
        </Card>

        <Card>
          <h2 className="mb-1 text-lg font-semibold">Acesso neste tenant</h2>
          <p className="mb-4 text-sm text-text-muted">
            Permissões desta conta no 9Router.
          </p>
          <div className="flex flex-wrap gap-2">
            {[
              ["Dashboard", status?.permissions?.dashboard],
              ["Chat", status?.permissions?.chat],
              ["API", status?.permissions?.api],
            ].map(([label, enabled]) => (
              <span
                key={label}
                className={`rounded-full px-3 py-1 text-xs font-medium ${
                  enabled ? "bg-primary/10 text-primary" : "bg-sidebar text-text-muted"
                }`}
              >
                {label}: {enabled ? "liberado" : "bloqueado"}
              </span>
            ))}
          </div>
        </Card>

        <Card>
          <div className="mb-4 flex flex-col items-start justify-between gap-3 sm:flex-row sm:items-center">
            <div>
              <h2 className="text-lg font-semibold">Chaves de API</h2>
              <p className="text-sm text-text-muted">
                Use estas chaves nas IDEs. Elas não são apagadas, só desativadas.
              </p>
            </div>
            {canCreateKeys && (
              <Button icon="add" onClick={() => setShowAddKey(true)}>
                Criar chave
              </Button>
            )}
          </div>

          {!canCreateKeys && (
            <p className="mb-3 text-sm text-amber-600 dark:text-amber-400">
              Esta conta não tem permissão de API.
            </p>
          )}

          {keys.length === 0 ? (
            <p className="py-6 text-center text-sm text-text-muted">Nenhuma chave ainda</p>
          ) : (
            <div className="flex flex-col divide-y divide-border-subtle">
              {keys.map((key) => (
                <div
                  key={key.id}
                  className={`flex items-center justify-between gap-3 py-3 ${key.isActive === false ? "opacity-60" : ""}`}
                >
                  <div className="min-w-0 flex-1 [overflow-wrap:anywhere]">
                    <p className="text-sm font-medium">{key.name}</p>
                    <code className="font-mono text-xs text-text-muted">
                      {visibleKeys.has(key.id) ? key.key : maskKey(key.key)}
                    </code>
                    <div className="mt-1 flex gap-2">
                      <button
                        type="button"
                        className="text-xs text-primary"
                        onClick={() => {
                          setVisibleKeys((prev) => {
                            const next = new Set(prev);
                            if (next.has(key.id)) next.delete(key.id);
                            else next.add(key.id);
                            return next;
                          });
                        }}
                      >
                        {visibleKeys.has(key.id) ? "Ocultar" : "Mostrar"}
                      </button>
                      <button
                        type="button"
                        className="text-xs text-primary"
                        onClick={() => navigator.clipboard?.writeText(key.key).catch(() => {})}
                      >
                        Copiar
                      </button>
                    </div>
                  </div>
                  <Toggle
                    size="sm"
                    checked={key.isActive ?? true}
                    onChange={(checked) => {
                      if (key.isActive && !checked) {
                        setConfirmState({
                          title: "Desativar chave",
                          message: `Desativar "${key.name}"? Ela para de funcionar até ser reativada.`,
                          onConfirm: () => {
                            setConfirmState(null);
                            handleToggleKey(key.id, false);
                          },
                        });
                      } else {
                        handleToggleKey(key.id, checked);
                      }
                    }}
                  />
                </div>
              ))}
            </div>
          )}
        </Card>

        <Modal isOpen={showAddKey} title="Criar chave de API" onClose={() => setShowAddKey(false)}>
          <form onSubmit={handleCreateKey} className="flex flex-col gap-3">
            <Input
              placeholder="Nome da chave"
              value={newKeyName}
              onChange={(e) => setNewKeyName(e.target.value)}
              required
            />
            <Button type="submit" variant="primary" disabled={!newKeyName.trim()}>
              Criar
            </Button>
          </form>
        </Modal>

        <Modal isOpen={!!createdKey} title="Chave criada" onClose={() => setCreatedKey(null)}>
          {createdKey && (
            <div className="flex flex-col gap-3">
              <p className="text-sm text-text-muted">Copie esta chave agora e guarde em local seguro.</p>
              <code className="block break-all rounded-lg bg-sidebar p-3 font-mono text-sm select-all">
                {createdKey.key}
              </code>
              <Button
                variant="primary"
                icon="content_copy"
                onClick={() => navigator.clipboard?.writeText(createdKey.key).catch(() => {})}
              >
                Copiar chave
              </Button>
            </div>
          )}
        </Modal>

        <ConfirmModal
          isOpen={!!confirmState}
          onClose={() => setConfirmState(null)}
          onConfirm={confirmState?.onConfirm}
          title={confirmState?.title || ""}
          message={confirmState?.message || ""}
          confirmText="Desativar"
          cancelText="Cancelar"
          variant="danger"
        />
      </main>
    </div>
  );
}
