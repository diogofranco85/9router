"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Card, Button, Input, Toggle, Modal } from "@/shared/components";
import BrandLogo from "@/shared/components/BrandLogo";
import { ConfirmModal } from "@/shared/components/Modal";
import { registerPasskey, supportsPasskeys } from "@/shared/utils/webauthnClient";

async function logout() {
  try {
    const res = await fetch("/api/auth/logout", { method: "POST" });
    if (res.ok) window.location.assign("/login");
  } catch {
    window.location.assign("/login");
  }
}

export default function AccountPageClient() {
  const [status, setStatus] = useState(null);
  const [keys, setKeys] = useState([]);
  const [error, setError] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [pwdSaving, setPwdSaving] = useState(false);
  const [pwdOk, setPwdOk] = useState(false);
  const [showAddKey, setShowAddKey] = useState(false);
  const [newKeyName, setNewKeyName] = useState("");
  const [createdKey, setCreatedKey] = useState(null);
  const [visibleKeys, setVisibleKeys] = useState(new Set());
  const [confirmState, setConfirmState] = useState(null);
  const [loading, setLoading] = useState(true);
  const [totpEnabled, setTotpEnabled] = useState(false);
  const [totpSetup, setTotpSetup] = useState(null); // { secret, otpauthUrl, qrDataUrl }
  const [totpCode, setTotpCode] = useState("");
  const [totpBusy, setTotpBusy] = useState(false);
  const [passkeys, setPasskeys] = useState([]);
  const [passkeyBusy, setPasskeyBusy] = useState(false);
  const [passkeyName, setPasskeyName] = useState("MacBook / iPhone");

  const load = useCallback(async () => {
    try {
      const [statusRes, keysRes] = await Promise.all([
        fetch("/api/auth/status", { cache: "no-store" }),
        fetch("/api/keys", { cache: "no-store" }),
      ]);
      let nextStatus = null;
      if (statusRes.ok) {
        nextStatus = await statusRes.json();
        setStatus(nextStatus);
      }
      if (keysRes.ok) {
        const data = await keysRes.json();
        setKeys(data.keys || []);
      }
      if (nextStatus?.userId) {
        const [totpRes, pkRes] = await Promise.all([
          fetch("/api/auth/mfa/totp/setup", { cache: "no-store" }),
          fetch("/api/auth/mfa/passkeys", { cache: "no-store" }),
        ]);
        if (totpRes.ok) {
          const totp = await totpRes.json();
          setTotpEnabled(!!totp.totpEnabled);
        }
        if (pkRes.ok) {
          const pk = await pkRes.json();
          setPasskeys(pk.passkeys || []);
        }
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleChangePassword = async (e) => {
    e.preventDefault();
    setError("");
    setPwdOk(false);
    if (newPassword !== confirmPassword) {
      setError("New passwords do not match");
      return;
    }
    setPwdSaving(true);
    try {
      const res = await fetch("/api/auth/change-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Failed to change password");
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setPwdOk(true);
    } catch (err) {
      setError(err.message);
    } finally {
      setPwdSaving(false);
    }
  };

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
  const isUserAccount = !!status?.userId;

  const beginTotpSetup = async () => {
    setError("");
    setTotpBusy(true);
    try {
      const res = await fetch("/api/auth/mfa/totp/setup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "begin" }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Failed to start TOTP setup");
      setTotpSetup({
        secret: data.secret,
        otpauthUrl: data.otpauthUrl,
        qrDataUrl: data.qrDataUrl || null,
      });
      setTotpCode("");
    } catch (err) {
      setError(err.message);
    } finally {
      setTotpBusy(false);
    }
  };

  const confirmTotpSetup = async (e) => {
    e.preventDefault();
    setError("");
    setTotpBusy(true);
    try {
      const res = await fetch("/api/auth/mfa/totp/setup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "confirm", code: totpCode }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Invalid code");
      setTotpEnabled(true);
      setTotpSetup(null);
      setTotpCode("");
    } catch (err) {
      setError(err.message);
    } finally {
      setTotpBusy(false);
    }
  };

  const disableTotp = async () => {
    setError("");
    const password = window.prompt("Enter your password to disable 2FA");
    if (password == null) return;
    setTotpBusy(true);
    try {
      const res = await fetch("/api/auth/mfa/totp/setup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "disable", password }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Failed to disable 2FA");
      setTotpEnabled(false);
      setTotpSetup(null);
    } catch (err) {
      setError(err.message);
    } finally {
      setTotpBusy(false);
    }
  };

  const addPasskey = async () => {
    setError("");
    setPasskeyBusy(true);
    try {
      const optRes = await fetch("/api/auth/mfa/passkeys", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "options" }),
      });
      const optData = await optRes.json().catch(() => ({}));
      if (!optRes.ok) throw new Error(optData.error || "Failed to start passkey registration");
      const passkey = await registerPasskey({
        options: optData.options,
        challengeKey: optData.challengeKey,
        name: passkeyName,
      });
      setPasskeys((prev) => [...prev, passkey]);
    } catch (err) {
      setError(err.message || "Passkey registration failed");
    } finally {
      setPasskeyBusy(false);
    }
  };

  const removePasskey = async (id) => {
    setPasskeyBusy(true);
    setError("");
    try {
      const res = await fetch("/api/auth/mfa/passkeys", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "delete", id }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Failed to remove passkey");
      setPasskeys((prev) => prev.filter((p) => p.id !== id));
    } catch (err) {
      setError(err.message);
    } finally {
      setPasskeyBusy(false);
    }
  };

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
          <span className="text-sm text-text-muted">Account</span>
        </div>
        <div className="flex items-center gap-1">
          {showChat && (
            <Link
              href="/chat"
              className="inline-flex items-center gap-1.5 rounded-[10px] px-3 py-2 text-sm text-text-muted transition hover:bg-surface-2 hover:text-text-main"
            >
              <span className="material-symbols-outlined text-[18px]">forum</span>
              <span className="hidden sm:inline">Chat</span>
            </Link>
          )}
          {showDashboard && (
            <Link
              href="/dashboard"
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
            title="Logout"
          >
            <span className="material-symbols-outlined text-[18px]">logout</span>
            <span className="hidden sm:inline">Logout</span>
          </button>
        </div>
      </header>

      <div className="mx-auto flex max-w-2xl flex-col gap-6 p-6">
        {error && (
          <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-600 dark:text-red-400">
            {error}
          </div>
        )}

        <Card>
          <h2 className="mb-1 text-lg font-semibold">Account</h2>
          <p className="mb-4 text-sm text-text-muted">
            {status?.email || status?.displayName || "Signed in"}
            {status?.isLegacyAdmin ? " · Shared admin" : ""}
          </p>
          {status?.permissions && (
            <p className="mb-4 text-xs text-text-muted">
              Permissions:{" "}
              {[
                status.permissions.dashboard && "Dashboard",
                status.permissions.chat && "Chat",
                status.permissions.api && "API",
              ].filter(Boolean).join(" · ") || "None"}
            </p>
          )}

          <form onSubmit={handleChangePassword} className="flex flex-col gap-3">
            <h3 className="text-sm font-semibold">Change password</h3>
            <Input
              type="password"
              placeholder="Current password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              required
            />
            <Input
              type="password"
              placeholder="New password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              required
              minLength={6}
            />
            <Input
              type="password"
              placeholder="Confirm new password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              required
              minLength={6}
            />
            {pwdOk && <p className="text-xs text-green-600 dark:text-green-400">Password updated</p>}
            <Button type="submit" variant="primary" loading={pwdSaving}>
              Update password
            </Button>
          </form>
        </Card>

        {isUserAccount && (
          <Card>
            <h2 className="mb-1 text-lg font-semibold">Security</h2>
            <p className="mb-4 text-sm text-text-muted">
              Use an authenticator app as a second factor after password, or a passkey as an alternative to password.
            </p>

            <div className="mb-6 flex flex-col gap-3 border-b border-border-subtle pb-6">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-sm font-semibold">Authenticator app (OTP)</h3>
                  <p className="text-xs text-text-muted">
                    {totpEnabled
                      ? "Enabled — required after password login."
                      : "Not enabled. Scan the QR code with Google Authenticator, 1Password, etc."}
                  </p>
                </div>
                {totpEnabled ? (
                  <Button size="sm" variant="ghost" loading={totpBusy} onClick={disableTotp}>
                    Disable
                  </Button>
                ) : (
                  <Button size="sm" variant="secondary" loading={totpBusy} onClick={beginTotpSetup}>
                    Set up
                  </Button>
                )}
              </div>

              {totpSetup && (
                <form onSubmit={confirmTotpSetup} className="flex flex-col gap-3 rounded-lg bg-sidebar/60 p-3">
                  <p className="text-xs text-text-muted">
                    Scan this QR code with your authenticator app, then enter a 6-digit code.
                  </p>
                  {totpSetup.qrDataUrl ? (
                    <div className="flex justify-center rounded-lg bg-white p-3">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={totpSetup.qrDataUrl}
                        alt="TOTP QR code"
                        width={220}
                        height={220}
                        className="h-[220px] w-[220px]"
                      />
                    </div>
                  ) : null}
                  <p className="text-xs text-text-muted">Or enter this key manually:</p>
                  <code className="break-all rounded bg-bg px-2 py-1 font-mono text-xs select-all">
                    {totpSetup.secret}
                  </code>
                  <Input
                    label="Verification code"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    value={totpCode}
                    onChange={(e) => setTotpCode(e.target.value)}
                    required
                  />
                  <div className="flex gap-2">
                    <Button type="submit" variant="primary" loading={totpBusy} disabled={totpCode.length < 6}>
                      Confirm & enable
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      onClick={() => {
                        setTotpSetup(null);
                        setTotpCode("");
                      }}
                    >
                      Cancel
                    </Button>
                  </div>
                </form>
              )}
            </div>

            <div className="flex flex-col gap-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-sm font-semibold">Passkeys</h3>
                  <p className="text-xs text-text-muted">
                    Alternative to password — Face ID, Touch ID, Windows Hello, or a security key. Not asked after password login.
                  </p>
                </div>
              </div>

              {passkeys.length === 0 ? (
                <p className="text-sm text-text-muted">No passkeys yet.</p>
              ) : (
                <div className="flex flex-col divide-y divide-border-subtle">
                  {passkeys.map((pk) => (
                    <div key={pk.id} className="flex items-center justify-between gap-3 py-2">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium">{pk.name}</p>
                        <p className="text-xs text-text-muted">
                          Added {pk.createdAt ? new Date(pk.createdAt).toLocaleDateString() : "—"}
                        </p>
                      </div>
                      <Button
                        size="sm"
                        variant="ghost"
                        loading={passkeyBusy}
                        onClick={() => removePasskey(pk.id)}
                      >
                        Remove
                      </Button>
                    </div>
                  ))}
                </div>
              )}

              {supportsPasskeys() ? (
                <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
                  <Input
                    label="Passkey name"
                    value={passkeyName}
                    onChange={(e) => setPasskeyName(e.target.value)}
                    placeholder="My laptop"
                  />
                  <Button variant="secondary" loading={passkeyBusy} onClick={addPasskey}>
                    Add passkey
                  </Button>
                </div>
              ) : (
                <p className="text-xs text-amber-600 dark:text-amber-400">
                  This browser does not support passkeys.
                </p>
              )}
            </div>
          </Card>
        )}

        <Card>
          <div className="mb-4 flex items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold">API keys</h2>
              <p className="text-sm text-text-muted">
                Use these keys in IDEs. Keys cannot be deleted — only disabled.
              </p>
            </div>
            {canCreateKeys && (
              <Button icon="add" onClick={() => setShowAddKey(true)}>
                Create key
              </Button>
            )}
          </div>

          {!canCreateKeys && (
            <p className="mb-3 text-sm text-amber-600 dark:text-amber-400">
              Your account does not have API permission.
            </p>
          )}

          {keys.length === 0 ? (
            <p className="py-6 text-center text-sm text-text-muted">No API keys yet</p>
          ) : (
            <div className="flex flex-col divide-y divide-border-subtle">
              {keys.map((key) => (
                <div
                  key={key.id}
                  className={`flex items-center justify-between gap-3 py-3 ${key.isActive === false ? "opacity-60" : ""}`}
                >
                  <div className="min-w-0 flex-1">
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
                        {visibleKeys.has(key.id) ? "Hide" : "Show"}
                      </button>
                      <button
                        type="button"
                        className="text-xs text-primary"
                        onClick={() => navigator.clipboard?.writeText(key.key).catch(() => {})}
                      >
                        Copy
                      </button>
                    </div>
                  </div>
                  <Toggle
                    size="sm"
                    checked={key.isActive ?? true}
                    onChange={(checked) => {
                      if (key.isActive && !checked) {
                        setConfirmState({
                          title: "Disable API key",
                          message: `Disable "${key.name}"? It will stop working until re-enabled.`,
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

        <Modal isOpen={showAddKey} title="Create API key" onClose={() => setShowAddKey(false)}>
          <form onSubmit={handleCreateKey} className="flex flex-col gap-3">
            <Input
              placeholder="Key name"
              value={newKeyName}
              onChange={(e) => setNewKeyName(e.target.value)}
              required
            />
            <Button type="submit" variant="primary" disabled={!newKeyName.trim()}>
              Create
            </Button>
          </form>
        </Modal>

        <Modal isOpen={!!createdKey} title="API key created" onClose={() => setCreatedKey(null)}>
          {createdKey && (
            <div className="flex flex-col gap-3">
              <p className="text-sm text-text-muted">Copy this key now. Store it securely.</p>
              <code className="block break-all rounded-lg bg-sidebar p-3 font-mono text-sm select-all">
                {createdKey.key}
              </code>
              <Button
                variant="primary"
                icon="content_copy"
                onClick={() => navigator.clipboard?.writeText(createdKey.key).catch(() => {})}
              >
                Copy key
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
          confirmText="Disable"
          cancelText="Cancel"
          variant="danger"
        />
      </div>
    </div>
  );
}
