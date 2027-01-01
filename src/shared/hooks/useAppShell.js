"use client";

import { useEffect, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import {
  APP_SHELL_STORAGE_KEY,
  appBaseFromPath,
  appConsoleFromStatus,
} from "@/shared/utils/appPaths";

const SHELL_EVENT = "app-shell";

function readStoredShell() {
  try {
    const value = sessionStorage.getItem(APP_SHELL_STORAGE_KEY);
    return value === "dashboard" || value === "workspace" || value === "chat" ? value : "";
  } catch {
    return "";
  }
}

function writeStoredShell(consoleName) {
  try {
    sessionStorage.setItem(APP_SHELL_STORAGE_KEY, consoleName);
    window.dispatchEvent(new Event(SHELL_EVENT));
  } catch {
    // Ignore private-mode storage failures.
  }
}

function subscribeShell(onStoreChange) {
  window.addEventListener(SHELL_EVENT, onStoreChange);
  window.addEventListener("storage", onStoreChange);
  return () => {
    window.removeEventListener(SHELL_EVENT, onStoreChange);
    window.removeEventListener("storage", onStoreChange);
  };
}

let statusRequest = null;

function loadAuthStatus() {
  if (!statusRequest) {
    statusRequest = fetch("/api/auth/status", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .catch(() => null)
      .finally(() => {
        statusRequest = null;
      });
  }
  return statusRequest;
}

function consoleFromPath(pathname, stored) {
  if (pathname?.startsWith("/workspace")) return "workspace";
  if (pathname?.startsWith("/dashboard")) return "dashboard";
  if (pathname?.startsWith("/chat")) return stored || "workspace";
  return "dashboard";
}

export function useAppShell() {
  const pathname = usePathname();
  const stored = useSyncExternalStore(subscribeShell, readStoredShell, () => "");
  const consoleName = consoleFromPath(pathname, stored);

  useEffect(() => {
    if (pathname?.startsWith("/workspace")) {
      writeStoredShell("workspace");
      return undefined;
    }
    if (pathname?.startsWith("/dashboard")) {
      writeStoredShell("dashboard");
      return undefined;
    }
    if (!pathname?.startsWith("/chat")) return undefined;

    let cancelled = false;
    loadAuthStatus().then((status) => {
      if (cancelled || !status) return;
      writeStoredShell(appConsoleFromStatus(status));
    });

    return () => {
      cancelled = true;
    };
  }, [pathname]);

  return {
    pathname,
    consoleName,
    appBase: appBaseFromPath(pathname, consoleName),
    isWorkspace: consoleName === "workspace",
    isChatOnly: consoleName === "chat",
  };
}
