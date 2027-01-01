"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import { THEME_CONFIG } from "@/shared/constants/config";
import { normalizeWorkspaceLayout, normalizeWorkspaceTheme, resolveWorkspaceTheme } from "@/shared/utils/workspaceTheme";

const useThemeStore = create(
  persist(
    (set, get) => ({
      theme: THEME_CONFIG.defaultTheme,
      layout: "enterprise",
      locked: false,
      layoutLocked: false,
      workspaceThemeChosen: false,
      managedTheme: THEME_CONFIG.defaultTheme,
      managedLayout: "enterprise",

      setLayout: (layout) => {
        if (get().locked || get().layoutLocked) return;
        document.documentElement.dataset.layout = layout;
        set({ layout });
      },

      setTheme: (theme) => {
        if (get().locked) return;
        const nextTheme = normalizeWorkspaceTheme(theme);
        set({
          theme: nextTheme,
          workspaceThemeChosen: get().layoutLocked ? true : get().workspaceThemeChosen,
        });
        applyTheme(nextTheme);
      },

      toggleTheme: () => {
        if (get().locked) return;
        const currentTheme = get().theme;
        const newTheme = currentTheme === "dark" ? "light" : "dark";
        get().setTheme(newTheme);
      },

      applyManagedAppearance: ({ theme, layout } = {}) => {
        const nextTheme = normalizeWorkspaceTheme(theme);
        const nextLayout = normalizeWorkspaceLayout(layout);
        document.documentElement.dataset.layout = nextLayout;
        applyTheme(nextTheme);
        set({
          locked: true,
          layoutLocked: true,
          managedTheme: nextTheme,
          managedLayout: nextLayout,
        });
      },

      applyWorkspaceAppearance: ({ theme, layout } = {}) => {
        const nextLayout = normalizeWorkspaceLayout(layout);
        const nextTheme = resolveWorkspaceTheme({
          adminTheme: theme,
          storedTheme: get().theme,
          userChoseTheme: get().workspaceThemeChosen,
        });
        document.documentElement.dataset.layout = nextLayout;
        applyTheme(nextTheme);
        set({
          locked: false,
          layoutLocked: true,
          theme: nextTheme,
          managedTheme: normalizeWorkspaceTheme(theme),
          managedLayout: nextLayout,
        });
      },

      unlockAppearance: () => {
        set({ locked: false, layoutLocked: false });
        const { theme, layout } = get();
        document.documentElement.dataset.layout = layout === "glass" ? "glass" : "enterprise";
        applyTheme(theme);
      },

      initTheme: () => {
        const { theme, layout, locked, layoutLocked, managedTheme, managedLayout } = get();
        if (locked) {
          document.documentElement.dataset.layout = managedLayout === "glass" ? "glass" : "enterprise";
          applyTheme(managedTheme);
          return;
        }
        document.documentElement.dataset.layout = (layoutLocked ? managedLayout : layout) === "glass" ? "glass" : "enterprise";
        applyTheme(theme);
      },
    }),
    {
      name: THEME_CONFIG.storageKey,
      partialize: (state) => ({
        theme: state.theme,
        layout: state.layout,
        workspaceThemeChosen: state.workspaceThemeChosen,
      }),
    }
  )
);

function applyTheme(theme) {
  if (typeof window === "undefined") return;

  const root = document.documentElement;
  const systemTheme = window.matchMedia("(prefers-color-scheme: dark)").matches
    ? "dark"
    : "light";

  const effectiveTheme = theme === "system" ? systemTheme : theme;

  if (effectiveTheme === "dark") {
    root.classList.add("dark");
  } else {
    root.classList.remove("dark");
  }
}

export default useThemeStore;
