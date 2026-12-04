"use client";

import { type ReactNode, type RefObject, useEffect, useRef } from "react";
import { Icon, type IconName } from "@/components/ui/icon";
import { cn } from "@/lib/cn";
import { docKind } from "@/lib/documents";
import type { useVoiceMode, VoicePhase } from "../hooks/use-voice-mode";
import type { Source, Turn } from "../types";

type Voice = ReturnType<typeof useVoiceMode>;

const STATUS: Record<VoicePhase, string> = {
  off: "",
  listening: "Ouvindo…",
  thinking: "Procurando nos documentos…",
  speaking: "Falando",
  paused: "Pausado",
  unsupported: "Sem reconhecimento de voz",
  denied: "Microfone bloqueado",
};

const COLS = 64;
const ROWS = 7;

function Wave({
  level,
  phase,
}: {
  level: RefObject<number>;
  phase: VoicePhase;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const phaseRef = useRef(phase);
  phaseRef.current = phase;

  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    const g = el.getContext("2d");
    if (!g) return;
    const hist = new Array<number>(COLS).fill(0);
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let raf = 0;
    const draw = () => {
      const dpr = devicePixelRatio || 1;
      const w = el.clientWidth;
      const h = el.clientHeight;
      if (el.width !== Math.round(w * dpr)) {
        el.width = Math.round(w * dpr);
        el.height = Math.round(h * dpr);
      }
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, w, h);
      const css = getComputedStyle(el);
      const speaking = phaseRef.current === "speaking";
      g.fillStyle = css.getPropertyValue(speaking ? "--teal" : "--ink-soft");
      hist.push(level.current ?? 0);
      hist.shift();
      const gap = w / COLS;
      const step = Math.min(7, h / (ROWS * 2 + 1));
      const t = still ? 0 : performance.now() / 400;
      for (let i = 0; i < COLS; i++) {
        const v = (hist[i] ?? 0) * (0.6 + 0.4 * Math.sin(i * 0.7 + t));
        for (let r = -ROWS; r <= ROWS; r++) {
          const d = Math.abs(r) / ROWS;
          if (d > Math.max(0.07, v)) continue;
          g.globalAlpha = (1 - d) * 0.85;
          g.beginPath();
          g.arc(i * gap + gap / 2, h / 2 + r * step, 1.5, 0, Math.PI * 2);
          g.fill();
        }
      }
      g.globalAlpha = 1;
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [level]);

  return <canvas ref={canvas} aria-hidden className="h-24 w-full" />;
}

function RoundButton({
  icon,
  label,
  onClick,
  tone = "plain",
  disabled,
}: {
  icon: IconName;
  label: string;
  onClick: () => void;
  tone?: "plain" | "main" | "danger";
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={label}
      aria-label={label}
      className={cn(
        "grid size-12 place-items-center rounded-full border transition-[scale,background-color,opacity] duration-150 ease-out active:scale-[0.95] disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-teal focus-visible:outline-offset-2",
        tone === "main" &&
          "size-14 border-teal bg-teal text-on-accent hover:bg-teal-strong",
        tone === "plain" &&
          "border-border bg-surface-2 text-ink hover:bg-surface-3",
        tone === "danger" &&
          "border-border bg-surface-2 text-danger hover:bg-surface-3",
      )}
    >
      <Icon name={icon} size={tone === "main" ? 22 : 19} />
    </button>
  );
}

export function VoiceMode({
  voice,
  turn,
  cited,
  onCite,
}: {
  voice: Voice;
  turn?: Turn;
  cited: boolean;
  onCite: (s: Source) => void;
}) {
  const { phase, heard, progress, problem, level, stop, pause, interrupt } =
    voice;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        stop();
      } else if (
        e.key === " " &&
        !(e.target instanceof HTMLElement && e.target.closest("button,input"))
      ) {
        e.preventDefault();
        pause();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [stop, pause]);

  const answer = turn?.answer?.answer ?? "";
  const words = answer.split(/\s+/).filter(Boolean);
  const said = Math.min(
    words.length,
    Math.ceil(progress * 1.04 * words.length),
  );
  const source = turn?.answer?.sources[0];
  const showAnswer =
    (phase === "speaking" || (phase === "paused" && answer)) && turn?.answer;
  const live = phase === "listening" || phase === "speaking";

  let caption: ReactNode;
  if (phase === "unsupported")
    caption = (
      <span className="text-ink-soft">
        Este navegador não transcreve voz. Use o Chrome, o Edge ou o Safari, ou
        digite a pergunta.
      </span>
    );
  else if (phase === "denied")
    caption = (
      <span className="text-ink-soft">
        Libere o microfone para este site (no cadeado da barra de endereço) e
        tente de novo.
      </span>
    );
  else if (problem) caption = <span className="text-ink-soft">{problem}</span>;
  else if (phase === "thinking")
    caption = (
      <span className="text-ink-faint">
        Procurando nos documentos que valem hoje…
      </span>
    );
  else if (showAnswer)
    caption = (
      <>
        {words.slice(0, said).join(" ")}{" "}
        <span className="text-ink-faint">{words.slice(said).join(" ")}</span>
      </>
    );
  else
    caption = heard ? (
      <span className="text-ink-soft">{heard}</span>
    ) : (
      <span className="text-ink-faint">Pode falar, estou ouvindo.</span>
    );

  return (
    <div
      role="dialog"
      aria-modal="false"
      aria-label="Conversa por voz"
      className="absolute inset-0 z-30 flex flex-col bg-bg transition-opacity duration-200 ease-out starting:opacity-0"
    >
      <div className="flex h-14 shrink-0 items-center gap-2 px-4 sm:px-8">
        <span
          className={cn(
            "inline-flex h-7 items-center gap-2 rounded-full px-3 text-[12.5px] transition-colors duration-200",
            live
              ? "bg-teal-soft text-teal-strong"
              : "bg-surface-2 text-ink-soft",
          )}
        >
          <span
            aria-hidden
            className={cn(
              "size-1.5 rounded-full",
              live ? "bg-teal motion-safe:animate-pulse" : "bg-ink-faint",
            )}
          />
          {STATUS[phase]}
        </span>
        <span className="ml-auto text-[12.5px] text-ink-faint">
          Conversa por voz
        </span>
      </div>

      <div className="flex min-h-0 flex-1 flex-col justify-center-safe overflow-y-auto px-6 sm:px-10">
        <div className="mx-auto w-full max-w-[640px]">
          <Wave level={level} phase={phase} />
          <p
            aria-live="polite"
            className="mt-6 min-h-[5.6em] font-medium text-[clamp(19px,2.2vw,24px)] text-ink leading-snug tracking-[-0.01em]"
          >
            {caption}
          </p>
          <div className="mt-4 h-9">
            {source && showAnswer ? (
              <button
                type="button"
                onClick={() => onCite(source)}
                className={cn(
                  "inline-flex h-8 items-center gap-1.5 rounded-full border border-teal-mist bg-teal-soft px-3 text-[12.5px] text-teal-strong transition-[opacity,translate] duration-300 ease-out",
                  cited
                    ? "opacity-100"
                    : "pointer-events-none translate-y-1.5 opacity-0",
                )}
              >
                <Icon name="docs" size={13} />
                {docKind(source.document).label}
                <span className="opacity-70">
                  v{source.version} · item {source.item}
                </span>
              </button>
            ) : null}
          </div>
        </div>
      </div>

      <div className="shrink-0 pt-2 pb-6">
        <div className="flex items-center justify-center gap-3">
          <RoundButton
            icon="mic"
            label="Falar agora"
            onClick={interrupt}
            disabled={phase === "unsupported" || phase === "denied"}
          />
          <RoundButton
            icon={phase === "paused" ? "play" : "pause"}
            label={phase === "paused" ? "Continuar" : "Pausar"}
            tone="main"
            onClick={pause}
            disabled={
              phase !== "listening" &&
              phase !== "speaking" &&
              phase !== "paused"
            }
          />
          <RoundButton icon="chat" label="Voltar para o texto" onClick={stop} />
          <RoundButton
            icon="close"
            label="Encerrar a conversa por voz"
            tone="danger"
            onClick={stop}
          />
        </div>
        <p className="mt-3 text-center text-[12px] text-ink-faint pointer-coarse:hidden max-sm:hidden">
          Espaço pausa · Esc encerra · a fala é transcrita pelo navegador
        </p>
      </div>
    </div>
  );
}
