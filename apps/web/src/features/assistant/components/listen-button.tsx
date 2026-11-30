"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/ui/icon";

/**
 * Lê a resposta em voz alta (GET /api/speech?interactionId=). Mínimo de propósito:
 * o visual definitivo é do front novo. Só manda o id; o texto sai da API no servidor.
 * fetch + blob, não <audio src>: uma requisição por leitura (sem Range repetindo a síntese)
 * e a mensagem de erro do servidor chega ao visitante.
 */
export function ListenButton({ interactionId }: { interactionId: string }) {
  const [state, setState] = useState<"idle" | "loading" | "playing">("idle");
  const [error, setError] = useState<string | null>(null);
  const audio = useRef<HTMLAudioElement | null>(null);
  const url = useRef<string | null>(null);

  const stop = () => {
    audio.current?.pause();
    audio.current = null;
    if (url.current) URL.revokeObjectURL(url.current);
    url.current = null;
    setState("idle");
  };
  // biome-ignore lint/correctness/useExhaustiveDependencies: só ao desmontar
  useEffect(() => stop, []);

  const play = async () => {
    setError(null);
    setState("loading");
    try {
      const res = await fetch(
        `/api/speech?interactionId=${encodeURIComponent(interactionId)}`,
      );
      if (!res.ok) {
        const body: unknown = await res.json().catch(() => null);
        throw new Error(
          body && typeof body === "object" && "message" in body
            ? String(body.message)
            : "Não consegui carregar o áudio.",
        );
      }
      url.current = URL.createObjectURL(await res.blob());
      audio.current = new Audio(url.current);
      audio.current.onended = stop;
      setState("playing");
      await audio.current.play();
    } catch (e) {
      stop();
      setError(e instanceof Error ? e.message : "Não consegui tocar o áudio.");
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={state === "idle" ? play : stop}
        aria-busy={state === "loading"}
        className="inline-flex items-center gap-1 text-[13px] text-ink-soft hover:text-ink"
      >
        <Icon name="volume" size={13} />
        {state === "loading"
          ? "Carregando áudio…"
          : state === "playing"
            ? "Parar leitura"
            : "Ouvir resposta"}
      </button>
      {error ? (
        <span role="status" className="text-[12.5px] text-ink-soft">
          {error}
        </span>
      ) : null}
    </>
  );
}
