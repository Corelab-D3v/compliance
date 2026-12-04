"use client";

import { useEffect, useState } from "react";
import { Icon } from "@/components/ui/icon";
import {
  dmyDate,
  type RulerVersion,
  VigenciaRuler,
} from "@/components/ui/vigencia-ruler";
import { cn } from "@/lib/cn";
import { diffWords, firstSentence, type Section } from "@/lib/sections";

export type HeroFrame = {
  date: string;
  label: string;
  version: string;
  validFrom: string;
  validTo: string | null;
  text: string;
  sections: Section[];
};

const markCls = "hl-mark text-ink";

function Marked({ text, other }: { text: string; other: string }) {
  return (
    <>
      {diffWords(other, text)
        .filter((s) => s.type !== "del")
        .map((s, i) =>
          s.type === "add" ? (
            // biome-ignore lint/suspicious/noArrayIndexKey: segmentos fixos do diff
            <mark key={i} className={markCls}>
              {s.text}
            </mark>
          ) : (
            // biome-ignore lint/suspicious/noArrayIndexKey: segmentos fixos do diff
            <span key={i}> {s.text} </span>
          ),
        )}
    </>
  );
}

export function HeroProduct({
  question,
  title,
  heading,
  frames,
  versions,
  today,
}: {
  question: string;
  title: string;
  heading: string;
  frames: HeroFrame[];
  versions: RulerVersion[];
  today: string;
}) {
  const [i, setI] = useState(frames.length - 1);
  const [auto, setAuto] = useState(true);
  const f = frames[i];
  const other = frames[(i + 1) % frames.length].text;
  const at = f.sections.findIndex((s) => s.heading === heading);
  const near = f.sections.slice(Math.max(0, at - 1), at + 3);

  useEffect(() => {
    if (!auto || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const id = setInterval(() => setI((n) => (n + 1) % frames.length), 4800);
    return () => clearInterval(id);
  }, [auto, frames.length]);

  const pick = (n: number) => {
    setAuto(false);
    setI(n);
  };

  return (
    <div className="overflow-hidden rounded-[18px] border border-border bg-surface shadow-[0_40px_80px_-48px_rgb(11_46_39/0.45),0_16px_32px_-28px_rgb(11_46_39/0.3)]">
      <div className="flex items-center gap-3 border-border border-b px-4 py-2.5 sm:px-5">
        <span className="text-[13px] text-ink-soft max-sm:hidden">
          Regras de
        </span>
        <div role="tablist" aria-label="Data das regras" className="flex gap-1">
          {frames.map((fr, n) => (
            <button
              key={fr.date}
              type="button"
              role="tab"
              aria-selected={n === i}
              onClick={() => pick(n)}
              className={cn(
                "h-7 rounded-full px-3 text-[12.5px] tabular-nums transition-[background-color,color] duration-200",
                n === i
                  ? "bg-inverse text-on-inverse"
                  : "text-ink-soft hover:bg-surface-2 hover:text-ink",
              )}
            >
              {fr.label}
            </button>
          ))}
        </div>
        <span className="ml-auto hidden items-center gap-1.5 text-[12px] text-ink-faint sm:flex">
          <span className="size-1.5 rounded-full bg-success" /> dados reais da
          demo
        </span>
      </div>

      <div className="grid lg:grid-cols-[minmax(0,1fr)_minmax(0,0.9fr)]">
        <div className="flex flex-col gap-6 px-4 py-6 sm:px-8 sm:py-8">
          <div className="flex justify-end">
            <p className="max-w-[85%] rounded-[20px] rounded-br-[6px] bg-surface-3 px-4 py-2.5 text-[15px] text-ink leading-relaxed">
              {question}
            </p>
          </div>
          <div key={i} className="min-w-0 animate-fade">
            <p className="mb-2 flex flex-wrap items-center gap-1.5 text-[12.5px] text-ink-faint">
              <span className="size-1.5 rounded-full bg-success" />
              respondeu com fonte · regras de {dmyDate(f.date)}
            </p>
            <p className="text-[15.5px] text-ink leading-[1.7]">
              <Marked
                text={firstSentence(f.text)}
                other={firstSentence(other)}
              />
            </p>
            <span className="mt-3.5 inline-flex h-7 items-center gap-1.5 rounded-full border border-teal-mist bg-teal-soft px-2.5 text-[12.5px] text-teal-strong">
              <Icon name="docs" size={13} />
              {title}
              <span className="opacity-70">
                v{f.version} · item {heading.split(" ")[0]}
              </span>
            </span>
          </div>
          <div
            aria-hidden="true"
            className="mt-auto rounded-[18px] border border-border bg-surface px-4 pt-3.5 pb-2.5 shadow-[0_8px_24px_-18px_rgb(11_46_39/0.35)] max-sm:hidden"
          >
            <p className="text-[14.5px] text-ink-faint">
              Pergunte sobre o fundo…
            </p>
            <div className="mt-3 flex items-center gap-2 text-[12.5px] text-ink-soft">
              <Icon name="clip" size={16} />
              <span className="inline-flex h-7 items-center gap-1.5 rounded-full border border-border px-2.5">
                <Icon name="calendar" size={13} /> Regras de {dmyDate(f.date)}
              </span>
              <span className="ml-auto grid size-8 place-items-center rounded-full bg-teal text-on-accent">
                <Icon name="arrowUpRight" size={15} />
              </span>
            </div>
          </div>
        </div>

        <div className="border-border px-4 pt-6 pb-7 max-lg:border-t sm:px-7 lg:border-l">
          <p className="text-[12.5px] text-ink-faint">Documento citado</p>
          <p className="mt-1 font-semibold text-[15px] text-ink">{title}</p>
          <p className="mt-1 flex flex-wrap items-center gap-x-2 text-[12.5px] text-ink-soft">
            <span className="size-1.5 rounded-full bg-success" />v{f.version} ·{" "}
            {dmyDate(f.validFrom)} →{" "}
            {f.validTo ? dmyDate(f.validTo) : "em diante"}
          </p>
          <div className="mt-3">
            <VigenciaRuler
              versions={versions}
              date={f.date}
              today={today}
              size="sm"
            />
          </div>
          <ol key={i} className="mt-5 animate-fade space-y-4">
            {near.map((s) => {
              const cited = s.heading === heading;
              return (
                <li
                  key={s.heading}
                  className={cn(!cited && "opacity-50 max-sm:hidden")}
                >
                  <p className="font-semibold text-[13px] text-ink">
                    {s.heading}
                  </p>
                  <p className="mt-1 line-clamp-3 text-[13.5px] text-ink-soft leading-relaxed">
                    {cited ? <Marked text={s.text} other={other} /> : s.text}
                  </p>
                </li>
              );
            })}
          </ol>
        </div>
      </div>
    </div>
  );
}
