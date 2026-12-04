"use client";

import { useCallback, useSyncExternalStore } from "react";

const listeners = new Set<() => void>();
const subscribe = (cb: () => void) => {
  listeners.add(cb);
  window.addEventListener("storage", cb);
  return () => {
    listeners.delete(cb);
    window.removeEventListener("storage", cb);
  };
};

export function usePanelPref(key: string) {
  const collapsed = useSyncExternalStore(
    subscribe,
    () => localStorage.getItem(key) === "1",
    () => false,
  );
  const set = useCallback(
    (v: boolean | ((prev: boolean) => boolean)) => {
      const prev = localStorage.getItem(key) === "1";
      const next = typeof v === "function" ? v(prev) : v;
      localStorage.setItem(key, next ? "1" : "0");
      for (const l of listeners) l();
    },
    [key],
  );
  return [collapsed, set] as const;
}
