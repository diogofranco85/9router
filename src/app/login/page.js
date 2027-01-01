"use client";

import { toast } from "@/store/notificationStore";
import { useState, useEffect } from "react";
import Link from "next/link";
import { Card, Button, Input } from "@/shared/components";
import BrandLogo from "@/shared/components/BrandLogo";
import LanguageSwitcher from "@/shared/components/LanguageSwitcher";
import { authenticatePasskeyLogin, supportsPasskeys } from "@/shared/utils/webauthnClient";

const LOGIN_ERRORS = {
  oidc_user_not_allowed: "Esta conta está bloqueada no 9Router.",
  oidc_email_required: "O Bifrost não devolveu um e-mail para esta conta.",
  oidc_callback_failed: "Não foi possível concluir o login Bifrost. Tente de novo.",
  oidc_not_configured: "O login Bifrost ainda não está configurado.",
  oidc_invalid_state: "A sessão de login expirou. Inicie o login de novo.",
  oidc_missing_code: "O login foi cancelado ou ficou incompleto.",
  oidc_start_failed: "Não foi possível iniciar o login Bifrost.",
  invalid_request: "O Bifrost recusou o login. Tente de novo.",
  access_denied: "O login foi cancelado.",
};

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [resetHint, setResetHint] = useState("");
  const [retryAfter, setRetryAfter] = useState(0);
  const [loading, setLoading] = useState(false);
  const [hasPassword, setHasPassword] = useState(null);
  const [authMode, setAuthMode] = useState("password");
  const [ssoType, setSsoType] = useState("oidc");
  const [oidcConfigured, setOidcConfigured] = useState(false);
  const [bifrostLogin, setBifrostLogin] = useState(false);
  const [bifrostOnly, setBifrostOnly] = useState(false);
  const [oidcLoginLabel, setOidcLoginLabel] = useState("Sign in with OIDC");
  const [samlConfigured, setSamlConfigured] = useState(false);
  const [samlLoginLabel, setSamlLoginLabel] = useState("Sign in with SAML SSO");
  const [mustChange, setMustChange] = useState(false);
  const [newPassword, setNewPassword] = useState("");
  const [accessControlEnabled, setAccessControlEnabled] = useState(false);
  const [envPasswordBlocked, setEnvPasswordBlocked] = useState(false);
  const [mfa, setMfa] = useState(null); // { mfaToken, methods, user }
  const [totpCode, setTotpCode] = useState("");

  useEffect(() => {
    if (retryAfter <= 0) return;
    const id = setInterval(() => setRetryAfter((s) => (s > 0 ? s - 1 : 0)), 1000);
    return () => clearInterval(id);
  }, [retryAfter]);

  useEffect(() => {
    async function checkAuth() {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 5000);
      const baseUrl = typeof window !== "undefined" ? window.location.origin : "";

      try {
        const res = await fetch(`${baseUrl}/api/auth/status`, {
          signal: controller.signal,
        });
        clearTimeout(timeoutId);

        const code = new URLSearchParams(window.location.search).get("error");
        if (code) toast.error(LOGIN_ERRORS[code] || "Não foi possível entrar. Tente de novo.");

        if (res.ok) {
          const data = await res.json();
          if (data.authenticated === true || data.requireLogin === false) {
            if (data.mustChangePassword && data.bifrostOnly !== true) {
              window.location.assign("/account/change-password");
              return;
            }
            const dest = data.isAdmin === true
              ? "/dashboard"
              : data.permissions?.dashboard === true
                ? "/workspace"
                : data.permissions?.chat === true
                  ? "/chat"
                  : data.bifrostOnly === true
                    ? "/account"
                    : "/dashboard";
            window.location.assign(dest);
            return;
          }
          setHasPassword(!!data.hasPassword);
          setAuthMode(data.authMode || "password");
          setSsoType(data.ssoType || "oidc");
          setOidcConfigured(data.oidcConfigured === true);
          setBifrostLogin(data.bifrostLogin === true);
          setBifrostOnly(data.bifrostOnly === true);
          setOidcLoginLabel(data.oidcLoginLabel || (data.bifrostOnly ? "Entrar com Bifrost" : "Sign in with OIDC"));
          setSamlConfigured(data.samlConfigured === true);
          setSamlLoginLabel(data.samlLoginLabel || "Sign in with SAML SSO");
          setAccessControlEnabled(!!data.accessControlEnabled);
          setEnvPasswordBlocked(!!data.envPasswordBlocked);
        } else {
          setHasPassword(true);
        }
      } catch {
        clearTimeout(timeoutId);
        const code = new URLSearchParams(window.location.search).get("error");
        if (code) toast.error(LOGIN_ERRORS[code] || "Não foi possível entrar. Tente de novo.");
        setHasPassword(true);
      }
    }
    checkAuth();
  }, []);

  const redirectAfterLogin = (data) => {
    if (data.mustChangePassword) {
      window.location.assign("/account/change-password");
      return;
    }
    if (data.isAdmin === true) {
      window.location.assign("/dashboard");
      return;
    }
    if (data.permissions?.dashboard === true) {
      window.location.assign("/workspace");
      return;
    }
    if (data.permissions?.chat === true) {
      window.location.assign("/chat");
      return;
    }
    window.location.assign(data.bifrostOnly === true ? "/account" : "/dashboard");
  };

  const handleLogin = async (e) => {
    e.preventDefault();
    setLoading(true);
    setResetHint("");

    try {
      const payload = { password };
      if (accessControlEnabled && email.trim()) {
        payload.email = email.trim();
      }

      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));

      if (res.ok || data.requiresMfa) {
        if (data.requiresMfa) {
          setMfa({
            mfaToken: data.mfaToken,
            methods: data.methods || [],
            user: data.user,
          });
          setTotpCode("");
          return;
        }
        if (data.mustChangePassword && data.isLegacyAdmin) {
          setMustChange(true);
          return;
        }
        redirectAfterLogin(data);
      } else {
        toast.error(data.error || "Invalid credentials");
        if (data.resetHint) setResetHint(data.resetHint);
        if (data.retryAfter) setRetryAfter(Number(data.retryAfter));
      }
    } catch {
      toast.error("An error occurred. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  const handleTotpVerify = async (e) => {
    e.preventDefault();
    if (!mfa?.mfaToken) return;
    setLoading(true);
    try {
      const res = await fetch("/api/auth/mfa/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mfaToken: mfa.mfaToken, method: "totp", code: totpCode }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        toast.error(data.error || "Invalid code");
        if (data.retryAfter) setRetryAfter(Number(data.retryAfter));
        return;
      }
      redirectAfterLogin(data);
    } catch {
      toast.error("An error occurred. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  const handlePasskeyLogin = async () => {
    setLoading(true);
    try {
      const data = await authenticatePasskeyLogin({
        email: email.trim() || undefined,
      });
      redirectAfterLogin(data);
    } catch (err) {
      toast.error(err.message || "Passkey login failed");
    } finally {
      setLoading(false);
    }
  };

  const handleSetNewPassword = async (e) => {
    e.preventDefault();
    setLoading(true);
    try {
      const res = await fetch("/api/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword: password, newPassword }),
      });
      if (res.ok) {
        window.location.assign("/dashboard");
      } else {
        const data = await res.json();
        toast.error(data.error || "Failed to set password");
      }
    } catch {
      toast.error("An error occurred. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  const handleOidcLogin = () => {
    window.location.href = "/api/auth/oidc/start";
  };

  const handleSamlLogin = () => {
    window.location.href = "/api/auth/saml/start";
  };

  const oidcAvailable = bifrostOnly
    ? oidcConfigured
    : oidcConfigured && (accessControlEnabled || bifrostLogin || (ssoType === "oidc" && ["oidc", "both"].includes(authMode)));
  const samlAvailable = !bifrostOnly &&
    samlConfigured && ssoType === "saml" && ["oidc", "both"].includes(authMode) && !accessControlEnabled;
  const ssoAvailable = oidcAvailable || samlAvailable;
  const passwordAvailable = bifrostOnly
    ? false
    : authMode !== "oidc" || !(oidcConfigured || samlConfigured) || accessControlEnabled;
  const showEmailField = !bifrostOnly && accessControlEnabled;
  const sharedStillAllowed = !bifrostOnly && accessControlEnabled && !envPasswordBlocked;
  const passkeyLoginAvailable = !bifrostOnly && accessControlEnabled && supportsPasskeys();

  if (hasPassword === null) {
    return (
      <div className="login-page min-h-dvh flex items-center justify-center bg-bg p-4">
        <div className="text-center">
          <div className="inline-block animate-spin rounded-full h-8 w-8 border-b-2 border-primary"></div>
          <p className="text-text-muted mt-4">Loading...</p>
        </div>
      </div>
    );
  }

  return (
    <main className="login-page min-h-dvh flex flex-col items-center bg-bg relative bg-gray-100">
      <div className="landing-grid absolute inset-0 pointer-events-none" aria-hidden="true" />
      <header className="relative flex w-full items-center justify-between gap-3 border-b border-border-subtle bg-surface px-4 py-3 sm:px-10">
        <Link href="/" aria-label="Frani IA" className="min-w-0">
          <BrandLogo height={30} priority className="max-w-full" imgClassName="max-w-full" />
        </Link>
        <LanguageSwitcher className="shrink-0 text-sm" />
      </header>
      <div className="login-panel relative z-10 my-auto w-[calc(100%-2rem)] max-w-md">
        <div className="login-heading text-center mb-8">
          <svg aria-hidden="true" className="mx-auto mb-5 size-12 rounded-xl bg-primary/10 p-3 text-primary" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round">
            <rect x="4" y="10" width="16" height="12" rx="3" />
            <path d="M7 10V7a5 5 0 0 1 10 0v3M12 15v2" />
          </svg>
          <h1 className="mb-2 text-2xl font-bold tracking-tight text-text-main">
            {mustChange ? "Set a new password" : mfa ? "Two-factor authentication" : bifrostOnly ? "Acesse sua conta" : "Sign in"}
          </h1>
          {!mustChange && !mfa && <p className="text-text-muted">
            {bifrostOnly
              ? "Use sua conta Frani para entrar ou criar uma nova."
              : showEmailField
              ? "Sign in with your email and password or a passkey"
              : authMode === "oidc" && oidcConfigured
                ? "Sign in with your OIDC provider to access the dashboard"
                : "Enter your password to access the dashboard"}
          </p>}
        </div>

        <Card>
          {mustChange ? (
            <form onSubmit={handleSetNewPassword} className="flex flex-col gap-4">
              <p className="text-sm text-amber-600 dark:text-amber-400 text-center">
                Set a new password before accessing the dashboard remotely.
              </p>
              <div className="flex flex-col gap-2">
                <label htmlFor="new-password" className="text-sm font-medium">New password</label>
                <Input
                  id="new-password"
                  autoComplete="new-password"
                  type="password"
                  placeholder="Enter new password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  required
                  autoFocus
                />
              </div>
              <Button type="submit" variant="primary" className="w-full" loading={loading} disabled={!newPassword}>
                Set password
              </Button>
            </form>
          ) : mfa ? (
            <div className="flex flex-col gap-4">
              <p className="text-sm text-text-muted text-center">
                Enter the authenticator code for{" "}
                <span className="font-medium text-text-main">{mfa.user?.email}</span>
              </p>
              <form onSubmit={handleTotpVerify} className="flex flex-col gap-3">
                <Input
                  label="Authenticator code"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  placeholder="6-digit code"
                  value={totpCode}
                  onChange={(e) => setTotpCode(e.target.value)}
                  required
                  autoFocus
                />
                <Button type="submit" variant="primary" className="w-full" loading={loading} disabled={totpCode.length < 6}>
                  Verify
                </Button>
              </form>
              <Button
                type="button"
                variant="ghost"
                className="w-full"
                onClick={() => {
                  setMfa(null);
                  setTotpCode("");
                }}
              >
                Back
              </Button>
            </div>
          ) : (
          <div className="flex flex-col gap-4">
            {samlAvailable && (
              <Button type="button" variant="primary" className="w-full" onClick={handleSamlLogin}>
                {samlLoginLabel}
              </Button>
            )}

            {oidcAvailable && (
              <Button type="button" variant="primary" className="w-full" onClick={handleOidcLogin}>
                {oidcLoginLabel}
                <span aria-hidden="true">→</span>
              </Button>
            )}

            {ssoAvailable && passwordAvailable && <div className="h-px bg-border/60" />}

            {passwordAvailable && (
              <form onSubmit={handleLogin} className="flex flex-col gap-4">
                {showEmailField && (
                  <div className="flex flex-col gap-2">
                    <label htmlFor="login-email" className="text-sm font-medium">Email</label>
                    <Input
                      id="login-email"
                      type="email"
                      placeholder="user@example.com"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      required={envPasswordBlocked}
                      autoFocus
                    />
                  </div>
                )}

                <div className="flex flex-col gap-2">
                  <label htmlFor="login-password" className="text-sm font-medium">Password</label>
                  <Input
                    id="login-password"
                    type="password"
                    placeholder="Enter password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    autoFocus={!showEmailField && !oidcAvailable}
                  />
                  {retryAfter > 0 && (
                    <p className="text-xs text-amber-600 dark:text-amber-400">
                      Locked. Retry in <span className="font-mono">{retryAfter}s</span>.
                    </p>
                  )}
                  {resetHint && !accessControlEnabled && (
                    <p className="text-xs text-text-muted">
                      Forgot password? Open <code className="bg-sidebar px-1 rounded">9router</code> CLI on the host → <b>Settings</b> → <b>Reset Password to Default</b>.
                    </p>
                  )}
                </div>

                {sharedStillAllowed && (
                  <p className="text-xs text-text-muted text-center">
                    Leave email empty to use the shared admin password.
                  </p>
                )}

                <Button
                  type="submit"
                  variant="primary"
                  className="w-full"
                  loading={loading}
                  disabled={retryAfter > 0}
                >
                  {retryAfter > 0 ? `Wait ${retryAfter}s` : "Login"}
                </Button>

                {passkeyLoginAvailable && (
                  <>
                    <div className="h-px bg-border/60" />
                    <Button
                      type="button"
                      variant="secondary"
                      className="w-full"
                      loading={loading}
                      disabled={retryAfter > 0}
                      onClick={handlePasskeyLogin}
                    >
                      Sign in with passkey
                    </Button>
                  </>
                )}

                {!accessControlEnabled && (
                  <p className="text-xs text-center text-text-muted mt-2">
                    Default password is <code className="bg-sidebar px-1 rounded">123456</code>
                  </p>
                )}
                {hasPassword === false && !accessControlEnabled && (
                  <p className="text-xs text-center text-amber-600 dark:text-amber-400">
                    Security risk: no password set. You will be asked to set one when logging in remotely.
                  </p>
                )}
              </form>
            )}
          </div>
          )}
        </Card>
      </div>
      <div className="h-12 shrink-0" aria-hidden="true" />
    </main>
  );
}
