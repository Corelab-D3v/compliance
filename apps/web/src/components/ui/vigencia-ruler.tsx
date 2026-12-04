"use client";

import { type KeyboardEvent, type PointerEvent, useRef, useState } from "react";
import { cn } from "@/lib/cn";

export type RulerVersion = {
  id: string;
  version: string;
  validFrom: string;
  validTo: string | null;
};

const DAY = 86_400_000;
const t = (iso: string) => Date.parse(`${iso.slice(0, 10)}T00:00:00Z`);
const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const yearStart = (ms: number, add = 0) =>
  Date.UTC(new Date(ms).getUTCFullYear() + add, 0, 1);

export const dmyDate = (d: string) =>
  d.slice(0, 10).split("-").reverse().join("/");

export const versionAt = (versions: RulerVersion[], date: string) =>
  versions.find(
    (v) =>
      v.validFrom.slice(0, 10) <= date && (!v.validTo || v.validTo >= date),
  );

export function rulerDomain(versions: RulerVersion[], today: string) {
  const starts = versions.map((v) => t(v.validFrom));
  const start = yearStart(Math.min(t(today), ...starts));
  const end = yearStart(Math.max(t(today), ...starts) + 120 * DAY, 1);
  return { start, end };
}

export function VigenciaRuler({
  versions,
  date,
  today,
  onChange,
  size = "md",
  label = "Data das regras",
  className,
}: {
  versions: RulerVersion[];
  date: string;
  today: string;
  onChange?: (date: string) => void;
  size?: "sm" | "md" | "lg";
  label?: string;
  className?: string;
}) {
  const track = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState(false);
  const { start, end } = rulerDomain(versions, today);
  const at = (ms: number) =>
    Math.min(100, Math.max(0, ((ms - start) / (end - start)) * 100));
  const current = versionAt(versions, date);
  const years: number[] = [];
  for (let y = start; y < end; y = yearStart(y, 1)) years.push(y);

  const setFromX = (x: number) => {
    const box = track.current?.getBoundingClientRect();
    if (!box || !onChange) return;
    const f = Math.min(1, Math.max(0, (x - box.left) / box.width));
    onChange(iso(Math.round((start + f * (end - start)) / DAY) * DAY));
  };
  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (!onChange) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(true);
    setFromX(e.clientX);
  };
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    if (e.currentTarget.hasPointerCapture(e.pointerId)) setFromX(e.clientX);
  };
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    if (!onChange) return;
    const step = { ArrowRight: 1, ArrowLeft: -1, PageUp: 30, PageDown: -30 }[
      e.key
    ];
    if (e.key === "Home") onChange(iso(start));
    else if (e.key === "End") onChange(iso(end - DAY));
    else if (step) {
      const next = Math.min(end - DAY, Math.max(start, t(date) + step * DAY));
      onChange(iso(next));
    } else return;
    e.preventDefault();
  };

  const h = size === "sm" ? "h-6" : size === "lg" ? "h-11" : "h-8";
  const pos = at(t(date));

  return (
    <div className={cn("select-none", className)}>
      {/* biome-ignore lint/a11y/noStaticElementInteractions: vira slider só quando é editável */}
      {/* biome-ignore lint/a11y/useAriaPropsSupportedByRole: idem */}
      <div
        ref={track}
        role={onChange ? "slider" : "img"}
        tabIndex={onChange ? 0 : undefined}
        aria-label={
          onChange
            ? label
            : `${label}: ${dmyDate(date)}, vale a versão ${current?.version ?? "nenhuma"}`
        }
        aria-valuemin={onChange ? start : undefined}
        aria-valuemax={onChange ? end : undefined}
        aria-valuenow={onChange ? t(date) : undefined}
        aria-valuetext={
          onChange
            ? `${dmyDate(date)}, vale a versão ${current?.version ?? "nenhuma"}`
            : undefined
        }
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={() => setDragging(false)}
        onPointerCancel={() => setDragging(false)}
        onKeyDown={onKey}
        className={cn(
          "relative rounded-[4px] outline-offset-4",
          h,
          onChange && "cursor-ew-resize touch-none",
        )}
      >
        <div className="hatch absolute inset-0 rounded-[4px] bg-surface-2" />
        {versions.map((v) => {
          const from = at(t(v.validFrom));
          const to = v.validTo ? at(t(v.validTo) + DAY) : 100;
          const on = v.id === current?.id;
          const future = v.validFrom.slice(0, 10) > today;
          return (
            <div
              key={v.id}
              className={cn(
                "absolute inset-y-0 flex items-center overflow-hidden border-r-2 border-surface px-2 font-mono text-[11px] transition-colors duration-200",
                on
                  ? "bg-surface-3 text-on-accent"
                  : future
                    ? "border border-teal-mist border-dashed bg-surface text-teal"
                    : "bg-surface-3 text-ink-faint",
                size === "lg" && "text-[12.5px]",
              )}
              style={{ left: `${from}%`, width: `${Math.max(0, to - from)}%` }}
            >
              {/* A versão que passa a valer acende e a que deixa de valer esmaece (só opacidade) */}
              <span
                aria-hidden="true"
                className={cn(
                  "ruler-on absolute inset-0 bg-teal",
                  on ? "opacity-100" : "opacity-0",
                )}
              />
              <span className="relative truncate">v{v.version}</span>
            </div>
          );
        })}
        {/* Agulha por translate: a caixa tem a largura da trilha e fica toda à esquerda dela, então
            X% é a posição na trilha e nada transborda para a direita (sem rolagem horizontal) */}
        <div
          aria-hidden="true"
          data-drag={dragging || undefined}
          className="ruler-needle pointer-events-none absolute -inset-y-1.5 right-full w-full"
          style={{ translate: `${pos}% 0` }}
        >
          <div className="absolute inset-y-0 right-0 w-0.5 translate-x-1/2 bg-amber">
            <span className="absolute -top-1.5 left-1/2 size-3 -translate-x-1/2 rotate-45 rounded-[2px] bg-amber ring-2 ring-surface" />
          </div>
        </div>
      </div>
      <div className="relative mt-1.5 h-4 font-mono text-[10.5px] text-ink-faint">
        {years.map((y) => (
          <span
            key={y}
            className="absolute top-0 border-border-strong border-l pl-1"
            style={{ left: `${at(y)}%` }}
          >
            {new Date(y).getUTCFullYear()}
          </span>
        ))}
      </div>
    </div>
  );
}
