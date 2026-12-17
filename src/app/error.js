"use client";

import { useEffect } from "react";
import ErrorPageView from "@/shared/components/ErrorPageView";

export default function Error({ error, retry, reset }) {
  const recover = typeof retry === "function" ? retry : reset;

  useEffect(() => {
    console.error("[app/error]", error);
  }, [error]);

  const message =
    error instanceof Error && error.message
      ? error.message
      : "An unexpected error occurred. You can try again or go back to the dashboard.";
  const digest = error?.digest || null;

  return (
    <ErrorPageView
      code="500"
      title="Something went wrong"
      description={message}
      digest={digest}
      primaryAction={
        typeof recover === "function"
          ? { label: "Try again", icon: "refresh", onClick: () => recover() }
          : null
      }
      secondaryHref="/dashboard"
      secondaryLabel="Go to dashboard"
    />
  );
}
