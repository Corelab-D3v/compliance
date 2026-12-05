"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/ui/icon";
import { cn } from "@/lib/cn";
import { getVoice, setVoice, useVoice } from "../lib/voice-pref";
import { waveform } from "../lib/waveform";

const BARS = 32;
let stopCurrent: (() => void) | null = null;

export const stopListening = () => stopCurrent?.();

const clock = (s: number) => {
  const t = Math.max(0, Math.ceil(s));
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`;
};

export async function fetchSpeech(interactionId: string, voice = getVoice()) {
  const query = new URLSearchParams({ interactionId });
  if (voice !== "isabela") query.set("voz", voice);
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(`/api/speech?${query}`);
    if (res.ok) return res.arrayBuffer();
    if (res.status === 404 && attempt < 3) {
      await new Promise((r) => setTimeout(r, 1000));
      continue;
    }
    const body: unknown = await res.json().catch(() => null);
    throw new Error(
      body && typeof body === "object" && "message" in body
        ? String(body.message)
        : "Não consegui carregar a voz.",
    );
  }
}

/** Botão só de ícone das ações secundárias de uma resposta. */
export const iconAction =
  "grid size-8 place-items-center rounded-full text-ink-faint transition-colors pointer-coarse:size-11 hover:bg-surface-2 hover:text-ink focus-visible:outline-2 focus-visible:outline-teal focus-visible:outline-offset-1 disabled:cursor-wait";

type State = "idle" | "loading" | "paused" | "playing" | "error";

export function ListenButton({
  interactionId,
  onSpeaking,
}: {
  interactionId: string;
  onSpeaking?: (speaking: boolean) => void;
}) {
  const [state, setState] = useState<State>("idle");
  const [error, setError] = useState<string | null>(null);
  const [peaks, setPeaks] = useState<number[]>([]);
  const [time, setTime] = useState({ at: 0, total: 0 });
  const audio = useRef<HTMLAudioElement | null>(null);
  const url = useRef<string | null>(null);
  const frame = useRef(0);
  const speaking = useRef(onSpeaking);
  speaking.current = onSpeaking;
  const voice = useVoice();
  const loadedVoice = useRef<string | null>(null);

  const tick = () => {
    const a = audio.current;
    if (!a) return;
    setTime({ at: a.currentTime, total: a.duration || 0 });
    frame.current = requestAnimationFrame(tick);
  };

  const pause = () => {
    cancelAnimationFrame(frame.current);
    audio.current?.pause();
    if (stopCurrent === pause) stopCurrent = null;
    speaking.current?.(false);
    setState((s) => (s === "playing" ? "paused" : s));
  };

  const resume = async () => {
    const a = audio.current;
    if (!a) return;
    if (stopCurrent && stopCurrent !== pause) stopCurrent();
    stopCurrent = pause;
    if (a.ended) a.currentTime = 0;
    setState("playing");
    speaking.current?.(true);
    try {
      await a.play();
      frame.current = requestAnimationFrame(tick);
    } catch {
      pause();
    }
  };

  const load = async () => {
    setError(null);
    setState("loading");
    try {
      const buffer = await fetchSpeech(interactionId);
      pause();
      if (url.current) URL.revokeObjectURL(url.current);
      loadedVoice.current = getVoice();
      setPeaks(waveform(buffer, BARS));
      url.current = URL.createObjectURL(
        new Blob([buffer], { type: "audio/wav" }),
      );
      const a = new Audio(url.current);
      a.onended = () => {
        pause();
        setState("paused");
        setTime({ at: a.duration, total: a.duration });
      };
      a.onloadedmetadata = () => setTime({ at: 0, total: a.duration });
      audio.current = a;
      await resume();
    } catch (e) {
      setState("error");
      setError(e instanceof Error ? e.message : "Não consegui tocar a voz.");
    }
  };

  // biome-ignore lint/correctness/useExhaustiveDependencies: só ao desmontar
  useEffect(
    () => () => {
      pause();
      audio.current = null;
      if (url.current) URL.revokeObjectURL(url.current);
    },
    [],
  );

  // biome-ignore lint/correctness/useExhaustiveDependencies: recarrega só quando a voz muda
  useEffect(() => {
    if (loadedVoice.current && loadedVoice.current !== voice) load();
  }, [voice]);

  if (state === "idle" || state === "loading" || state === "error") {
    const loading = state === "loading";
    return (
      <span
        data-active={error || loading ? "" : undefined}
        className="inline-flex items-center gap-1"
      >
        <button
          type="button"
          onClick={load}
          disabled={loading}
          aria-busy={loading}
          title={loading ? "Preparando a voz…" : "Ouvir a resposta"}
          className={iconAction}
        >
          {loading ? (
            <span aria-hidden className="flex h-3 items-end gap-[2px]">
              {[0, 1, 2].map((i) => (
                <span
                  key={i}
                  className="h-full w-[2px] origin-bottom rounded-full bg-teal motion-safe:animate-[eq_0.9s_ease-in-out_infinite]"
                  style={{ animationDelay: `${i * 0.15}s` }}
                />
              ))}
            </span>
          ) : (
            <Icon name="volume" size={15} />
          )}
          <span className="sr-only">
            {loading ? "Preparando a voz…" : "Ouvir a resposta"}
          </span>
        </button>
        {error ? (
          <span role="status" className="text-[12.5px] text-ink-soft">
            {error}
          </span>
        ) : null}
      </span>
    );
  }

  const playing = state === "playing";
  const progress = time.total > 0 ? time.at / time.total : 0;
  const seek = (i: number) => {
    const a = audio.current;
    if (!a?.duration) return;
    a.currentTime = (i / BARS) * a.duration;
    setTime({ at: a.currentTime, total: a.duration });
    if (!playing) resume();
  };

  return (
    <span
      data-active
      className="inline-flex h-8 items-center gap-2 rounded-full border border-border bg-surface py-1 pr-3 pl-1"
    >
      <button
        type="button"
        onClick={playing ? pause : resume}
        aria-label={playing ? "Pausar a leitura" : "Ouvir de novo"}
        className="grid size-6 shrink-0 place-items-center rounded-full bg-teal-strong text-on-accent transition-transform duration-150 ease-out active:scale-[0.94]"
      >
        <Icon name={playing ? "pause" : "play"} size={12} />
      </button>
      <span className="flex h-5 items-center gap-[2px]">
        {peaks.map((p, i) => (
          <button
            // biome-ignore lint/suspicious/noArrayIndexKey: barras fixas, na ordem do áudio
            key={i}
            type="button"
            tabIndex={-1}
            aria-hidden
            onClick={() => seek(i)}
            className="flex h-full w-[3px] items-center"
          >
            <span
              className={cn(
                "w-[2px] rounded-full transition-colors duration-150",
                (i + 0.5) / BARS <= progress ? "bg-teal" : "bg-border-strong",
              )}
              style={{ height: `${Math.round(p * 100)}%` }}
            />
          </button>
        ))}
      </span>
      <span className="w-8 text-right text-[12px] text-ink-faint tabular-nums">
        {clock(playing ? time.total - time.at : time.total)}
      </span>
      <button
        type="button"
        onClick={() => setVoice(voice === "isabela" ? "diego" : "isabela")}
        title="Trocar a voz"
        className="-mr-1.5 ml-0.5 inline-flex h-6 items-center rounded-full border border-border px-2 text-[11.5px] text-ink-soft transition-colors hover:bg-surface-2 hover:text-ink"
      >
        <span className="sr-only">Voz: </span>
        {voice === "isabela" ? "Isabela" : "Diego"}
      </button>
    </span>
  );
}
