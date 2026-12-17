"use client";

import Link from "next/link";
import { Button, Card } from "@/shared/components";
import BrandLogo from "@/shared/components/BrandLogo";

/**
 * Shared fallback UI for error / not-found pages — matches login/landing look.
 */
export default function ErrorPageView({
  code = "Error",
  title = "Something went wrong",
  description = "An unexpected error occurred. You can try again or go back to the dashboard.",
  digest = null,
  primaryAction = null,
  secondaryHref = "/dashboard",
  secondaryLabel = "Go to dashboard",
  embedded = false,
  showBrand = true,
}) {
  const content = (
    <>
      {showBrand ? (
        <div className={embedded ? "mb-4 text-center" : "mb-8 text-center"}>
          {!embedded && (
            <div className="mb-3 flex justify-center">
              <BrandLogo height={44} className="max-w-[200px]" imgClassName="max-w-full" />
            </div>
          )}
          <p className="font-mono text-xs uppercase tracking-[0.2em] text-text-muted">{code}</p>
        </div>
      ) : null}

      <Card className="flex flex-col gap-5">
        <div className="flex flex-col items-center gap-3 text-center">
          <div className="flex size-14 items-center justify-center rounded-full bg-primary/10 text-primary">
            <span className="material-symbols-outlined text-[28px]" aria-hidden="true">
              {code === "404" ? "travel_explore" : "error"}
            </span>
          </div>
          <div>
            <h1 className="text-xl font-semibold text-text-main">{title}</h1>
            <p className="mt-2 text-sm text-text-muted">{description}</p>
          </div>
        </div>

        {digest ? (
          <p className="rounded-lg bg-sidebar/70 px-3 py-2 text-center font-mono text-[11px] text-text-muted break-all">
            Ref: {digest}
          </p>
        ) : null}

        <div className="flex flex-col gap-2 sm:flex-row">
          {primaryAction ? (
            <Button
              type="button"
              variant="primary"
              className="w-full sm:flex-1"
              icon={primaryAction.icon || "refresh"}
              onClick={primaryAction.onClick}
            >
              {primaryAction.label}
            </Button>
          ) : null}
          <Link href={secondaryHref} className={primaryAction ? "w-full sm:flex-1" : "w-full"}>
            <Button type="button" variant="secondary" className="w-full" icon="dashboard">
              {secondaryLabel}
            </Button>
          </Link>
        </div>

        {!embedded ? (
          <p className="text-center text-xs text-text-muted">
            <Link href="/login" className="text-primary underline-offset-2 hover:underline">
              Sign in
            </Link>
            {" · "}
            <Link href="/chat" className="text-primary underline-offset-2 hover:underline">
              Chat
            </Link>
          </p>
        ) : null}
      </Card>
    </>
  );

  if (embedded) {
    return <div className="w-full max-w-md mx-auto py-8">{content}</div>;
  }

  return (
    <div className="min-h-dvh flex items-center justify-center bg-bg p-4 relative overflow-hidden">
      <div className="landing-grid absolute inset-0 pointer-events-none" aria-hidden="true" />
      <div
        className="pointer-events-none absolute -top-24 left-1/2 h-72 w-72 -translate-x-1/2 rounded-full opacity-40 blur-3xl"
        style={{ background: "radial-gradient(circle, rgba(229,106,74,0.35), transparent 70%)" }}
        aria-hidden="true"
      />
      <div className="relative z-10 w-full max-w-md">{content}</div>
    </div>
  );
}
