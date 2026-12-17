"use client";

import { useEffect } from "react";
import ErrorPageView from "@/shared/components/ErrorPageView";
import "./globals.css";

/**
 * Replaces the root layout when it fails — must render its own html/body
 * and import global styles so the 9Router look still applies.
 */
export default function GlobalError({ error, retry, reset }) {
  const recover = typeof retry === "function" ? retry : reset;

  useEffect(() => {
    console.error("[app/global-error]", error);
  }, [error]);

  const message =
    error instanceof Error && error.message
      ? error.message
      : "A critical error stopped the app from loading.";
  const digest = error?.digest || null;

  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <title>9Router — Error</title>
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var s=localStorage.getItem('theme');var t=s?(JSON.parse(s).state||{}).theme:'system';t=t||'system';var m=window.matchMedia('(prefers-color-scheme: dark)').matches;if(t==='dark'||(t==='system'&&m)){document.documentElement.classList.add('dark')}}catch(e){}})();`,
          }}
        />
      </head>
      <body className="font-sans antialiased">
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
          secondaryHref="/"
          secondaryLabel="Go home"
        />
      </body>
    </html>
  );
}
