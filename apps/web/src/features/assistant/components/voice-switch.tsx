"use client";

import { cn } from "@/lib/cn";
import { setVoice, useVoice, VOICE_OPTIONS } from "../lib/voice-pref";

export function VoiceSwitch({ className }: { className?: string }) {
  const voice = useVoice();
  const at = VOICE_OPTIONS.findIndex((v) => v.id === voice);
  return (
    <div
      role="radiogroup"
      aria-label="Voz da Lina"
      className={cn(
        "relative grid grid-cols-2 rounded-full border border-border bg-surface-2 p-0.5 text-[12.5px]",
        className,
      )}
    >
      <span
        aria-hidden="true"
        className="absolute inset-y-0.5 left-0.5 w-[calc(50%-2px)] rounded-full bg-surface shadow-[0_1px_2px_rgb(0_0_0/0.08)] transition-transform duration-200 ease-out"
        style={{ transform: `translateX(${at * 100}%)` }}
      />
      {VOICE_OPTIONS.map((v) => {
        const on = v.id === voice;
        return (
          // biome-ignore lint/a11y/useSemanticElements: segmentado com pílula deslizante
          <button
            key={v.id}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => setVoice(v.id)}
            className={cn(
              "relative z-10 h-7 rounded-full px-3 transition-colors duration-200",
              on ? "font-medium text-ink" : "text-ink-faint hover:text-ink",
            )}
          >
            {v.label}
          </button>
        );
      })}
    </div>
  );
}
