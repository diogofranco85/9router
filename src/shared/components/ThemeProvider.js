"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import useThemeStore from "@/store/themeStore";
import {
  isManagedAppearancePath,
  isWorkspaceAppearancePath,
  normalizeWorkspaceLayout,
  normalizeWorkspaceTheme,
} from "@/shared/utils/workspaceTheme";
import { APP_SHELL_STORAGE_KEY } from "@/shared/utils/appPaths";

export function ThemeProvider({ children, workspaceTheme = "system", workspaceLayout = "enterprise" }) {
  const pathname = usePathname();
  const initTheme = useThemeStore((state) => state.initTheme);
  const applyManagedAppearance = useThemeStore((state) => state.applyManagedAppearance);
  const applyWorkspaceAppearance = useThemeStore((state) => state.applyWorkspaceAppearance);
  const unlockAppearance = useThemeStore((state) => state.unlockAppearance);

  useEffect(() => {
    let cancelled = false;
    let unsubHydration = () => {};

    const applyForPath = () => {
      if (cancelled) return;

      let consoleName = "";
      try {
        consoleName = sessionStorage.getItem(APP_SHELL_STORAGE_KEY) || "";
      } catch {
        consoleName = "";
      }

      if (isWorkspaceAppearancePath(pathname, consoleName || (pathname?.startsWith("/chat") ? "workspace" : ""))) {
        applyWorkspaceAppearance({ theme: workspaceTheme, layout: workspaceLayout });
        fetch("/api/settings", { cache: "no-store" })
          .then((res) => (res.ok ? res.json() : null))
          .then((data) => {
            if (cancelled || !data) return;
            applyWorkspaceAppearance({
              theme: normalizeWorkspaceTheme(data.workspaceTheme),
              layout: normalizeWorkspaceLayout(data.workspaceLayout),
            });
          })
          .catch(() => {});
        return;
      }

      if (!isManagedAppearancePath(pathname)) {
        unlockAppearance();
        initTheme();
        return;
      }

      applyManagedAppearance({ theme: workspaceTheme, layout: workspaceLayout });
      fetch("/api/settings", { cache: "no-store" })
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (cancelled || !data) return;
          applyManagedAppearance({
            theme: normalizeWorkspaceTheme(data.workspaceTheme),
            layout: normalizeWorkspaceLayout(data.workspaceLayout),
          });
        })
        .catch(() => {});
    };

    if (useThemeStore.persist?.hasHydrated?.()) applyForPath();
    else unsubHydration = useThemeStore.persist?.onFinishHydration?.(applyForPath) || (() => {});

    return () => {
      cancelled = true;
      unsubHydration();
    };
  }, [
    applyManagedAppearance,
    applyWorkspaceAppearance,
    initTheme,
    pathname,
    unlockAppearance,
    workspaceLayout,
    workspaceTheme,
  ]);

  return children;
}
