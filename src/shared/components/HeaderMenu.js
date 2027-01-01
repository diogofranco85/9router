"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import PropTypes from "prop-types";
import { useTheme } from "@/shared/hooks/useTheme";
import { translate } from "@/i18n/runtime";
import { workspaceHeaderMenu } from "@/shared/utils/workspaceHeaderMenu";
import { logoutAndRedirect } from "@/shared/utils/logoutClient";
import UserAvatar from "@/shared/components/UserAvatar";
import { useAppShell } from "@/shared/hooks/useAppShell";

const THEME_LABELS = {
  light: "Light",
  dark: "Dark",
  system: "System",
};

export default function HeaderMenu({ displayName = "", avatarUrl = "" }) {
  const { isWorkspace, isChatOnly } = useAppShell();
  const settingsHref = isWorkspace ? "/workspace/account" : isChatOnly ? "/account" : "/dashboard/profile";
  const [open, setOpen] = useState(false);
  const menuRef = useRef(null);
  const { theme, setTheme } = useTheme();
  const items = workspaceHeaderMenu(isChatOnly ? "/account" : "/workspace/account");

  useEffect(() => {
    if (!open) return undefined;

    const onPointerDown = (event) => {
      if (!menuRef.current?.contains(event.target)) setOpen(false);
    };
    const onKeyDown = (event) => {
      if (event.key === "Escape") setOpen(false);
    };

    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  if (!isWorkspace && !isChatOnly) {
    return (
      <Link
        href={settingsHref}
        className="flex size-8 items-center justify-center rounded-full bg-primary/10 text-[11px] font-semibold text-primary hover:bg-primary/15 transition-all"
        title="Configurações"
        aria-label="Abrir configurações"
      >
        <UserAvatar name={displayName} src={avatarUrl} size={32} />
      </Link>
    );
  }

  return (
    <div className="relative" ref={menuRef}>
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        className="flex size-8 items-center justify-center rounded-full bg-primary/10 text-[11px] font-semibold text-primary hover:bg-primary/15 transition-all"
        title="Conta"
        aria-label="Abrir menu da conta"
        aria-haspopup="menu"
        aria-expanded={open}
      >
        <UserAvatar name={displayName} src={avatarUrl} size={32} />
      </button>

      {open && (
        <div
          role="menu"
          className="absolute right-0 z-50 mt-2 w-56 rounded-xl border border-border bg-surface p-2 shadow-lg"
        >
          <Link
            href={items[0].href}
            role="menuitem"
            onClick={() => setOpen(false)}
            className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-text-main hover:bg-surface-2"
          >
            <span className="material-symbols-outlined text-[18px] text-text-muted">person</span>
            {translate(items[0].label)}
          </Link>

          <div className="my-2 border-t border-border" />
          <p className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-wide text-text-muted">
            {translate(items[1].label)}
          </p>
          <div className="grid grid-cols-3 gap-1 px-1 pb-1">
            {items[1].options.map((option) => (
              <button
                key={option}
                type="button"
                role="menuitemradio"
                aria-checked={theme === option}
                onClick={() => setTheme(option)}
                className={`rounded-lg px-2 py-1.5 text-xs font-medium transition-colors ${
                  theme === option ? "bg-primary text-white" : "text-text-muted hover:bg-surface-2 hover:text-text-main"
                }`}
              >
                {translate(THEME_LABELS[option])}
              </button>
            ))}
          </div>

          <div className="my-2 border-t border-border" />
          <button
            type="button"
            role="menuitem"
            onClick={() => logoutAndRedirect()}
            className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-text-main hover:bg-surface-2"
          >
            <span className="material-symbols-outlined text-[18px] text-text-muted">logout</span>
            {translate(items[2].label)}
          </button>
        </div>
      )}
    </div>
  );
}

HeaderMenu.propTypes = {
  displayName: PropTypes.string,
  avatarUrl: PropTypes.string,
};
