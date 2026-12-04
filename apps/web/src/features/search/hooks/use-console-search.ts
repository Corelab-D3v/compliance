"use client";

import { useEffect, useRef, useState } from "react";
import { searchConsoleAction } from "../services/search.action";
import type { SearchGroup } from "../types";

export type SearchState =
  | { status: "idle" }
  | { status: "loading"; groups: SearchGroup[] | null }
  | { status: "done"; groups: SearchGroup[] }
  | { status: "error" };

const DEBOUNCE_MS = 200;

/**
 * Chama a busca do servidor 200 ms depois da última tecla. Server action não aceita AbortSignal
 * (e o Next as despacha uma por vez): "cancelar" é descartar a resposta que chegou depois de outra busca.
 */
export function useConsoleSearch(query: string) {
  const [state, setState] = useState<SearchState>({ status: "idle" });
  const [retry, setRetry] = useState(0);
  const seq = useRef(0);

  // biome-ignore lint/correctness/useExhaustiveDependencies: retry só força uma nova tentativa da mesma busca
  useEffect(() => {
    const id = ++seq.current;
    const q = query.trim();
    if (q.length < 2) {
      setState({ status: "idle" });
      return;
    }
    setState((s) => ({
      status: "loading",
      groups:
        s.status === "done" || s.status === "loading"
          ? (s.groups ?? null)
          : null,
    }));
    const timer = setTimeout(() => {
      searchConsoleAction(q).then(
        (groups) => id === seq.current && setState({ status: "done", groups }),
        () => id === seq.current && setState({ status: "error" }),
      );
    }, DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [query, retry]);

  return { state, retry: () => setRetry((n) => n + 1) };
}
