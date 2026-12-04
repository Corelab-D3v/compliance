"use client";

import { useSyncExternalStore } from "react";

export type Theme = "light" | "dark";

export function subscribeRoot(cb: () => void) {
  const mo = new MutationObserver(cb);
  mo.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["data-theme", "data-lang"],
  });
  return () => mo.disconnect();
}

export const readTheme = (): Theme =>
  document.documentElement.dataset.theme === "dark" ? "dark" : "light";

export function useTheme(): Theme {
  return useSyncExternalStore(subscribeRoot, readTheme, () => "light");
}
