"use client";

import { useSyncExternalStore } from "react";
import { Icon } from "@/components/ui/icon";
import { cn } from "@/lib/cn";
import { runThemeTransition } from "./theme-transition";
import { type Lang, switchLang } from "./translate";
import { readTheme, subscribeRoot, type Theme, useTheme } from "./use-theme";

const readLang = (): Lang =>
  document.documentElement.dataset.lang === "en" ? "en" : "pt";

function store(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {}
}

const btn =
  "pref-btn press inline-flex h-9 items-center justify-center gap-1.5 rounded-[8px] px-2.5 text-[13px] max-sm:px-1.5 font-semibold text-ink-soft transition-[color,background-color,scale] duration-150 hover:bg-surface-3 hover:text-ink";

export function PreferenceToggles({ className }: { className?: string }) {
  const theme = useTheme();
  const lang = useSyncExternalStore(subscribeRoot, readLang, () => "pt");
  const dark = theme === "dark";

  return (
    <div className={cn("flex items-center", className)}>
      <button
        type="button"
        className={btn}
        aria-label={dark ? "Usar tema claro" : "Usar tema escuro"}
        title={dark ? "Tema claro" : "Tema escuro"}
        onClick={(e) => {
          const next: Theme = readTheme() === "dark" ? "light" : "dark";
          store("lina:theme", next);
          const root = document.documentElement;
          runThemeTransition(
            () => {
              root.dataset.theme = next;
              root.style.colorScheme = next;
            },
            { x: e.clientX, y: e.clientY },
          );
        }}
      >
        <Icon name={dark ? "sun" : "moon"} size={17} />
      </button>
      <button
        type="button"
        className={btn}
        aria-label={lang === "en" ? "Ver em português" : "View in English"}
        title={lang === "en" ? "Português" : "English"}
        onClick={() => {
          const next: Lang = readLang() === "en" ? "pt" : "en";
          store("lina:lang", next);
          switchLang(next);
        }}
      >
        <Icon name="globe" size={16} />
        <span className="notranslate max-sm:sr-only" translate="no">
          {lang === "en" ? "PT" : "EN"}
        </span>
      </button>
    </div>
  );
}
