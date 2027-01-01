"use client";

import { toast } from "@/store/notificationStore";
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Button, Input, Modal } from "@/shared/components";
import BrandLogo from "@/shared/components/BrandLogo";
import UserAvatar from "@/shared/components/UserAvatar";
import { ConfirmModal } from "@/shared/components/Modal";
import { listedKeyMask, revealListedApiKey } from "@/shared/utils/apiKeyDisplay";
import { accountPathForAccess } from "@/shared/utils/appPaths";
import {
  activityLevel,
  activitySummary,
  buildActivityWeeks,
} from "@/lib/usage/accountActivity";

const PERIODS = [
  { value: "7d", label: "Last 7 Days" },
  { value: "30d", label: "Last 30 Days" },
  { value: "60d", label: "Last 60 Days" },
];

const METRICS = [
  { value: "tokens", label: "Tokens" },
  { value: "cost", label: "Spend" },
  { value: "requests", label: "Requests" },
];

const LEVEL_CLASS = [
  "bg-surface-2",
  "bg-sky-200 dark:bg-sky-900",
  "bg-sky-300 dark:bg-sky-700",
  "bg-sky-500 dark:bg-sky-500",
  "bg-sky-700 dark:bg-sky-300",
];

async function logout() {
  try {
    const { logoutAndRedirect } = await import("@/shared/utils/logoutClient");
    await logoutAndRedirect();
  } catch {
    window.location.assign("/login");
  }
}

function money(value, digits = 2) {
  return `$${(Number(value) || 0).toFixed(digits)}`;
}

function compact(value) {
  return new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 }).format(Number(value) || 0);
}

function relativeDate(value) {
  if (!value) return "—";
  const then = new Date(value);
  if (Number.isNaN(then.getTime())) return "—";
  const days = Math.max(0, Math.round((Date.now() - then.getTime()) / 86400000));
  const stamp = then.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
  if (days === 0) return `Today ${stamp}`;
  if (days === 1) return `1 day ago ${stamp}`;
  return `${days} days ago ${stamp}`;
}

export default function AccountPageClient({ embedded = false }) {
  const [status, setStatus] = useState(null);
  const [keys, setKeys] = useState([]);
  const [stats, setStats] = useState(null);
  const [chart, setChart] = useState([]);
  const [yearChart, setYearChart] = useState([]);
  const [period, setPeriod] = useState("7d");
  const [metric, setMetric] = useState("cost");
  const [showAddKey, setShowAddKey] = useState(false);
  const [newKeyName, setNewKeyName] = useState("");
  const [createdKey, setCreatedKey] = useState(null);
  const [visibleKeys, setVisibleKeys] = useState(new Set());
  const [revealedKeys, setRevealedKeys] = useState({});
  const [confirmState, setConfirmState] = useState(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    const [statusRes, keysRes, statsRes, chartRes, yearRes] = await Promise.all([
      fetch("/api/auth/status", { cache: "no-store" }),
      fetch("/api/keys", { cache: "no-store" }),
      fetch(`/api/usage/stats?period=${period}`, { cache: "no-store" }),
      fetch(`/api/usage/chart?period=${period}`, { cache: "no-store" }),
      fetch("/api/usage/chart?period=all", { cache: "no-store" }),
    ]);
    return {
      status: statusRes.ok ? await statusRes.json() : null,
      keys: keysRes.ok ? ((await keysRes.json()).keys || []) : [],
      stats: statsRes.ok ? await statsRes.json() : null,
      chart: chartRes.ok ? await chartRes.json() : [],
      yearChart: yearRes.ok ? await yearRes.json() : [],
    };
  }, [period]);

  const applyAccountData = useCallback((data) => {
    if (data.status) setStatus(data.status);
    setKeys(data.keys);
    if (data.stats) setStats(data.stats);
    setChart(Array.isArray(data.chart) ? data.chart : []);
    setYearChart(Array.isArray(data.yearChart) ? data.yearChart : []);
  }, []);

  useEffect(() => {
    let cancelled = false;
    load()
      .then((data) => {
        if (!cancelled) applyAccountData(data);
      })
      .catch((err) => {
        if (!cancelled) toast.error(err.message);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [applyAccountData, load]);

  const handleCreateKey = async (e) => {
    e.preventDefault();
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
      toast.success("Chave de API criada com sucesso.");
      applyAccountData(await load());
    } catch (err) {
      toast.error(err.message);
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
        toast.success(isActive ? "Chave de API ativada." : "Chave de API desativada.");
      } else {
        const data = await res.json();
        toast.error(data.error || "Não foi possível atualizar a chave.");
      }
    } catch (err) {
      toast.error(err.message);
    }
  };

  const toggleReveal = async (id) => {
    if (visibleKeys.has(id)) {
      setVisibleKeys((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
      return;
    }
    const plain = revealedKeys[id] || await revealListedApiKey(id);
    if (!plain) {
      toast.error("Não foi possível revelar esta chave.");
      return;
    }
    setRevealedKeys((prev) => ({ ...prev, [id]: plain }));
    setVisibleKeys((prev) => new Set(prev).add(id));
  };

  const email = status?.oidcEmail || status?.email || "";
  const name = status?.oidcName || status?.displayName || "";
  const avatarUrl = status?.avatarUrl || "";
  const canCreateKeys = !status?.userId || status?.permissions?.api === true;
  const homeHref = accountPathForAccess({
    canWorkspace: status?.permissions?.dashboard === true || status?.isAdmin === true || status?.isLegacyAdmin === true,
    isAdmin: status?.isAdmin === true || status?.isLegacyAdmin === true,
  }).replace(/\/account$/, "") || "/account";
  const usageHref = embedded
    ? (homeHref === "/dashboard" ? "/dashboard/usage" : "/workspace/usage")
    : "/workspace/usage";

  const metricValue = metric === "tokens"
    ? (stats?.totalPromptTokens || 0) + (stats?.totalCompletionTokens || 0)
    : metric === "requests"
      ? stats?.totalRequests || 0
      : stats?.totalCost || 0;

  const topModels = useMemo(() => {
    return Object.values(stats?.byModel || {})
      .sort((a, b) => (b.cost || 0) - (a.cost || 0))
      .slice(0, 5);
  }, [stats]);

  const daily = useMemo(() => {
    const rows = (Array.isArray(yearChart) ? yearChart : []).map((row) => ({
      date: row.date || row.label,
      cost: row.cost || 0,
    })).filter((row) => /^\d{4}-\d{2}-\d{2}$/.test(row.date));
    return rows.slice(-371);
  }, [yearChart]);
  const summary = activitySummary(daily);
  const weeks = buildActivityWeeks(daily);
  const maxCost = Math.max(0, ...daily.map((day) => day.cost || 0));
  const monthLabels = weeks.map((week, index) => {
    const first = week[0]?.date;
    if (!first) return "";
    const month = new Date(`${first}T00:00:00`).toLocaleDateString("en-US", { month: "short" });
    const prev = weeks[index - 1]?.[0]?.date;
    const prevMonth = prev ? new Date(`${prev}T00:00:00`).toLocaleDateString("en-US", { month: "short" }) : "";
    return month !== prevMonth ? month : "";
  });
  const chartMax = Math.max(0, ...chart.map((row) => Number(row[metric]) || 0), 0.0001);
  const activeKeys = keys.filter((key) => key.isActive !== false && !key.expiresAt);
  const inactiveKeys = keys.filter((key) => key.isActive === false || key.expiresAt);
  const lastCreated = [...keys].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))[0];

  if (loading) {
    return (
      <div className={`flex items-center justify-center ${embedded ? "py-24" : "min-h-dvh bg-bg"}`}>
        <div className="inline-block h-8 w-8 animate-spin rounded-full border-b-2 border-primary" />
      </div>
    );
  }

  const body = (
    <div className={`flex flex-col gap-5 ${embedded ? "" : "account-content mx-auto max-w-5xl p-6"}`}>
      <div className="flex items-center gap-3">
        <UserAvatar name={name} email={email} src={avatarUrl} size={44} />
        <div className="min-w-0">
          <h1 className="truncate text-xl font-semibold text-text-main">{name || "Minha conta"}</h1>
          <p className="truncate text-sm text-text-muted">{email || "—"}</p>
        </div>
      </div>


      <section className="rounded-2xl border border-border-subtle bg-surface p-5">
        <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-sm font-semibold text-text-main">Usage summary</h2>
            <select
              value={period}
              onChange={(e) => setPeriod(e.target.value)}
              className="rounded-lg border border-border bg-bg px-2 py-1 text-xs text-text-main"
            >
              {PERIODS.map((item) => (
                <option key={item.value} value={item.value}>{item.label}</option>
              ))}
            </select>
            <div className="inline-flex rounded-lg bg-surface-2 p-0.5">
              {METRICS.map((item) => (
                <button
                  key={item.value}
                  type="button"
                  onClick={() => setMetric(item.value)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium ${
                    metric === item.value ? "bg-surface text-primary shadow-sm" : "text-text-muted"
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>
          <Link href={usageHref} className="text-xs font-medium text-text-muted hover:text-primary">
            View full activity
          </Link>
        </div>

        <div className="grid gap-6 lg:grid-cols-[minmax(0,1.4fr)_minmax(220px,0.8fr)]">
          <div>
            <p className="text-3xl font-semibold tracking-tight text-text-main">
              {metric === "cost" ? money(metricValue) : compact(metricValue)}
            </p>
            <div className="mt-4 flex h-40 items-end gap-1.5">
              {chart.map((row) => {
                const value = Number(row[metric]) || 0;
                const height = value > 0 ? Math.max(8, Math.round((value / chartMax) * 100)) : 0;
                return (
                  <div key={row.date || row.label} className="flex min-w-0 flex-1 flex-col items-center gap-1">
                    <div
                      className="w-full rounded-t bg-emerald-500/90"
                      style={{ height: `${height}%` }}
                      title={`${row.label}: ${metric === "cost" ? money(value) : compact(value)}`}
                    />
                    <span className="truncate text-[10px] text-text-muted">{row.label}</span>
                  </div>
                );
              })}
            </div>
          </div>
          <div>
            <p className="mb-3 text-sm font-medium text-text-main">Top models by spend</p>
            {topModels.length === 0 ? (
              <p className="text-sm text-text-muted">No usage in this period.</p>
            ) : (
              <div className="flex flex-col gap-2">
                {topModels.map((model) => (
                  <div key={`${model.rawModel}-${model.provider}`} className="flex items-center justify-between gap-3 text-sm">
                    <span className="truncate text-text-main">{model.rawModel}</span>
                    <span className="shrink-0 tabular-nums text-text-muted">{money(model.cost)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </section>

      <section className="rounded-2xl border border-border-subtle bg-surface p-5">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-text-main">Activity</h2>
          <span className="text-xs text-text-muted">Spend</span>
        </div>
        <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div>
            <p className="text-xs text-text-muted">Longest streak</p>
            <p className="text-sm font-semibold">{summary.streak} days</p>
          </div>
          <div>
            <p className="text-xs text-text-muted">Avg / day</p>
            <p className="text-sm font-semibold">{money(summary.avgDay, 5)}</p>
          </div>
          <div>
            <p className="text-xs text-text-muted">Avg / week</p>
            <p className="text-sm font-semibold">{money(summary.avgWeek, 4)}</p>
          </div>
          <div>
            <p className="text-xs text-text-muted">Total</p>
            <p className="text-sm font-semibold">{money(summary.total, 3)}</p>
          </div>
        </div>
        <div className="overflow-x-auto">
          <div className="mb-1 flex gap-1 pl-5">
            {weeks.map((week, index) => (
              <span key={week[0].date} className="w-2.5 text-[9px] text-text-muted">
                {monthLabels[index]}
              </span>
            ))}
          </div>
          <div className="flex gap-1">
            <div className="mr-1 flex flex-col gap-1 text-[9px] leading-[10px] text-text-muted">
              {["", "M", "", "W", "", "F", ""].map((label, index) => (
                <span key={index} className="h-2.5">{label}</span>
              ))}
            </div>
            {weeks.map((week) => (
              <div key={week[0].date} className="flex flex-col gap-1">
                {Array.from({ length: 7 }, (_, index) => {
                  const day = week[index];
                  if (!day) return <span key={`${week[0].date}-${index}`} className="size-2.5" />;
                  return (
                    <span
                      key={day.date}
                      title={`${day.date}: ${money(day.cost)}`}
                      className={`size-2.5 rounded-[2px] ${LEVEL_CLASS[activityLevel(day.cost, maxCost)]}`}
                    />
                  );
                })}
              </div>
            ))}
          </div>
          <div className="mt-3 flex items-center gap-1 text-[10px] text-text-muted">
            <span>Less</span>
            {LEVEL_CLASS.map((cls) => (
              <span key={cls} className={`size-2.5 rounded-[2px] ${cls}`} />
            ))}
            <span>More</span>
          </div>
        </div>
      </section>

      <section className="rounded-2xl border border-border-subtle bg-surface p-5">
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <h2 className="text-sm font-semibold text-text-main">
            API keys <span className="ml-1 rounded-full bg-surface-2 px-2 py-0.5 text-xs text-text-muted">{keys.length}</span>
          </h2>
          {canCreateKeys && (
            <Button icon="add" onClick={() => setShowAddKey(true)}>Create key</Button>
          )}
        </div>
        <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div>
            <p className="text-xs text-text-muted">Active keys</p>
            <p className="text-lg font-semibold">{activeKeys.length}</p>
          </div>
          <div>
            <p className="text-xs text-text-muted">Disabled / expired</p>
            <p className="text-lg font-semibold">{inactiveKeys.length}</p>
          </div>
          <div>
            <p className="text-xs text-text-muted">Last created</p>
            <p className="text-sm font-semibold">{relativeDate(lastCreated?.createdAt)}</p>
          </div>
        </div>
        {keys.length === 0 ? (
          <p className="py-6 text-center text-sm text-text-muted">Nenhuma chave ainda</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full text-left text-sm">
              <thead className="text-xs text-text-muted">
                <tr>
                  <th className="pb-2 font-medium">Name</th>
                  <th className="pb-2 font-medium">Key</th>
                  <th className="pb-2 font-medium">Workspace</th>
                  <th className="pb-2 font-medium">Created</th>
                  <th className="pb-2 font-medium" />
                </tr>
              </thead>
              <tbody>
                {keys.map((key) => (
                  <tr key={key.id} className={`border-t border-border-subtle ${key.isActive === false ? "opacity-60" : ""}`}>
                    <td className="py-3 font-medium">{key.name}</td>
                    <td className="py-3 font-mono text-xs text-text-muted">
                      {visibleKeys.has(key.id) ? (revealedKeys[key.id] || listedKeyMask(key)) : listedKeyMask(key)}
                    </td>
                    <td className="py-3 text-text-muted">{status?.tenantSlug || "Workspace"}</td>
                    <td className="py-3 text-text-muted">{relativeDate(key.createdAt).replace(/ \w{3} \d{1,2}, \d{4}$/, "")}</td>
                    <td className="py-3">
                      <div className="flex justify-end gap-2">
                        <button type="button" className="text-xs text-primary" onClick={() => toggleReveal(key.id)}>
                          {visibleKeys.has(key.id) ? "Hide" : "Show"}
                        </button>
                        <button
                          type="button"
                          className="text-xs text-primary"
                          onClick={async () => {
                            const plain = revealedKeys[key.id] || await revealListedApiKey(key.id);
                            if (plain) navigator.clipboard?.writeText(plain).catch(() => {});
                          }}
                        >
                          Copy
                        </button>
                        <button
                          type="button"
                          className="text-xs text-text-muted"
                          onClick={() => {
                            if (key.isActive !== false) {
                              setConfirmState({
                                title: "Desativar chave",
                                message: `Desativar "${key.name}"? Ela para de funcionar até ser reativada.`,
                                onConfirm: () => {
                                  setConfirmState(null);
                                  handleToggleKey(key.id, false);
                                },
                              });
                            } else {
                              handleToggleKey(key.id, true);
                            }
                          }}
                        >
                          {key.isActive === false ? "Enable" : "Disable"}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="grid gap-3 sm:grid-cols-2">
        <div className="rounded-2xl border border-border-subtle bg-surface p-5">
          <h2 className="mb-3 text-sm font-semibold">Conta</h2>
          <dl className="grid gap-2 text-sm">
            <div className="flex justify-between gap-3"><dt className="text-text-muted">E-mail</dt><dd className="truncate">{email || "—"}</dd></div>
            <div className="flex justify-between gap-3"><dt className="text-text-muted">Origem</dt><dd>{status?.bifrostOnly || status?.oidcLogin ? "Frani Accounts" : status?.loginMethod || "—"}</dd></div>
            <div className="flex justify-between gap-3"><dt className="text-text-muted">Workspace</dt><dd>{status?.tenantSlug || "—"}</dd></div>
          </dl>
        </div>
        <div className="rounded-2xl border border-border-subtle bg-surface p-5">
          <h2 className="mb-3 text-sm font-semibold">Acesso</h2>
          <div className="flex flex-wrap gap-2">
            {[
              ["Dashboard", status?.permissions?.dashboard],
              ["Chat", status?.permissions?.chat],
              ["API", status?.permissions?.api],
            ].map(([label, enabled]) => (
              <span
                key={label}
                className={`rounded-full px-3 py-1 text-xs font-medium ${
                  enabled ? "bg-primary/10 text-primary" : "bg-surface-2 text-text-muted"
                }`}
              >
                {label}: {enabled ? "liberado" : "bloqueado"}
              </span>
            ))}
          </div>
        </div>
      </section>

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
    </div>
  );

  if (embedded) return body;

  return (
    <div className="min-h-dvh bg-bg">
      <header className="flex items-center justify-between gap-3 border-b border-border-subtle px-4 py-3">
        <Link href={homeHref === "/account" ? "/account" : homeHref} className="inline-flex items-center" aria-label="Frani IA">
          <BrandLogo height={28} className="max-w-[140px]" imgClassName="max-w-full" />
        </Link>
        <button
          type="button"
          onClick={logout}
          className="inline-flex items-center gap-1.5 rounded-[10px] px-3 py-2 text-sm text-text-muted transition hover:bg-red-500/10 hover:text-red-500"
        >
          Sair
        </button>
      </header>
      {body}
    </div>
  );
}
