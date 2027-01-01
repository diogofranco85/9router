"use client";

import { useState, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";
import PropTypes from "prop-types";
import { DEFAULT_LOCALE, LOCALE_NAMES } from "@/i18n/config";
import { getPreferredLocale } from "@/i18n/preference";
import LanguageSwitcher from "./LanguageSwitcher";

const LOCALE_FLAGS = {
  en: "🇺🇸",
  "pt-BR": "🇧🇷",
  "pt-PT": "🇵🇹",
  es: "🇪🇸",
};

function subscribeLocale() {
  return () => {};
}

export default function HeaderLanguage({ labeled = false }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [localeVersion, setLocaleVersion] = useState(0);
  const locale = useSyncExternalStore(
    subscribeLocale,
    () => {
      void localeVersion;
      return getPreferredLocale();
    },
    () => DEFAULT_LOCALE,
  );
  const showLabel = labeled || pathname?.startsWith("/workspace");

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={showLabel
          ? "flex h-9 items-center gap-1.5 rounded-md px-1.5 text-sm text-text-muted hover:text-text-main transition-colors"
          : "flex size-8 items-center justify-center rounded-full text-text-muted hover:text-text-main hover:bg-white/45 dark:hover:bg-white/8 transition-all"}
        title="Idioma"
        aria-label="Selecionar idioma"
        aria-haspopup="dialog"
        aria-expanded={open}
      >
        <span aria-hidden="true" className="material-symbols-outlined" style={{ fontSize: "18px" }}>
          {showLabel ? "language" : "translate"}
        </span>
        {showLabel && (
          <>
            <span className="hidden sm:inline">{LOCALE_NAMES[locale] || locale}</span>
            <span aria-hidden="true">{LOCALE_FLAGS[locale] || "🌐"}</span>
          </>
        )}
      </button>

      <LanguageSwitcher
        hideTrigger
        isOpen={open}
        onClose={() => {
          setOpen(false);
          setLocaleVersion((value) => value + 1);
        }}
      />
    </>
  );
}

HeaderLanguage.propTypes = {
  labeled: PropTypes.bool,
};
