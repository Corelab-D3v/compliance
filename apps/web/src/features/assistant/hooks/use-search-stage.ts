"use client";

import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { loadCorpus } from "../services/corpus.action";
import type { CorpusDoc } from "../types";

const listeners = new Set<() => void>();
const subscribe = (cb: () => void) => {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
};

function usePref(key: string, fallback: () => boolean) {
  const value = useSyncExternalStore(
    subscribe,
    () => {
      try {
        const v = localStorage.getItem(key);
        if (v !== null) return v === "1";
      } catch {}
      return fallback();
    },
    () => false,
  );
  const set = useCallback(
    (v: boolean) => {
      try {
        localStorage.setItem(key, v ? "1" : "0");
      } catch {}
      for (const l of listeners) l();
    },
    [key],
  );
  return [value, set] as const;
}

const motionOk = () =>
  !window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export const useStagePref = () => usePref("lina-busca-animada", motionOk);

export const useSoundPref = () => usePref("lina-busca-som", () => false);

let cache: Promise<CorpusDoc[]> | null = null;

export function useCorpus() {
  const [docs, setDocs] = useState<CorpusDoc[]>([]);
  useEffect(() => {
    let alive = true;
    cache ??= loadCorpus().then((d) => {
      if (d.length === 0) cache = null;
      return d;
    });
    cache.then((d) => alive && setDocs(d));
    return () => {
      alive = false;
    };
  }, []);
  return docs;
}
