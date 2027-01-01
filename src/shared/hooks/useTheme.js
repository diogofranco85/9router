"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import useThemeStore from "@/store/themeStore";

function subscribeToSystemTheme(callback) {
  if (typeof window === "undefined") return () => {};
  const mediaQuery = window.matchMedia("(prefers-color-scheme: dark)");
  mediaQuery.addEventListener("change", callback);
  return () => mediaQuery.removeEventListener("change", callback);
}

function getSystemThemeSnapshot() {
  if (typeof window === "undefined") return false;
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

function getServerSnapshot() {
  return false;
}

export function useTheme() {
  const {
    theme,
    setTheme,
    toggleTheme,
    initTheme,
    locked,
    managedTheme,
  } = useThemeStore();

  const systemPrefersDark = useSyncExternalStore(
    subscribeToSystemTheme,
    getSystemThemeSnapshot,
    getServerSnapshot
  );

  const activeTheme = locked ? managedTheme : theme;

  useEffect(() => {
    initTheme();
  }, [initTheme]);

  useEffect(() => {
    if (activeTheme !== "system") return;

    const mediaQuery = window.matchMedia("(prefers-color-scheme: dark)");
    const handleChange = () => initTheme();

    mediaQuery.addEventListener("change", handleChange);
    return () => mediaQuery.removeEventListener("change", handleChange);
  }, [activeTheme, initTheme]);

  const isDark = activeTheme === "dark" || (activeTheme === "system" && systemPrefersDark);

  return {
    theme: activeTheme,
    setTheme,
    toggleTheme,
    isDark,
    locked,
  };
}
