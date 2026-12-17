"use client";

import { useEffect } from "react";
import ErrorPageView from "@/shared/components/ErrorPageView";

/** Keeps the dashboard chrome; only the content pane shows this fallback. */
export default function DashboardError({ error, retry, reset }) {
  const recover = typeof retry === "function" ? retry : reset;

  useEffect(() => {
    console.error("[dashboard/error]", error);
  }, [error]);

  const message =
    error instanceof Error && error.message
      ? error.message
      : "This dashboard view failed to load.";
  const digest = error?.digest || null;

  return (
    <ErrorPageView
      embedded
      code="500"
      title="Dashboard error"
      description={message}
      digest={digest}
      primaryAction={
        typeof recover === "function"
          ? { label: "Try again", icon: "refresh", onClick: () => recover() }
          : null
      }
      secondaryHref="/dashboard"
      secondaryLabel="Back to overview"
    />
  );
}
