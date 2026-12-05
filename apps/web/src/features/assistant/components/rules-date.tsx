"use client";

import {
  type CSSProperties,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { Icon } from "@/components/ui/icon";
import { cn } from "@/lib/cn";
import {
  addDays,
  buildTimeline,
  clampDate,
  dateAt,
  dmy,
  type Era,
  eraOf,
  inForce,
  position,
  type Timeline,
} from "../lib/rules-timeline";
import type { CorpusDoc } from "../types";

const LABEL_W = 132;
const MONTHS = [
  "jan",
  "fev",
  "mar",
  "abr",
  "mai",
  "jun",
  "jul",
  "ago",
  "set",
  "out",
  "nov",
  "dez",
];

const DOT: Record<Era, string> = {
  none: "bg-ink-faint",
  old: "bg-orange",
  current: "bg-teal",
  future: "bg-ink-faint",
};

const ERA_TEXT: Record<Era, string> = {
  none: "Antes de qualquer regra publicada",
  old: "Regras antigas",
  current: "Regras atuais",
  future: "Futuro: valem as regras de hoje",
};

function monthTicks(tl: Timeline) {
  const out: { label: string; at: number; minor: boolean }[] = [];
  const d = new Date(`${tl.start}T00:00:00Z`);
  d.setUTCDate(1);
  for (;;) {
    const iso = d.toISOString().slice(0, 10);
    if (iso > tl.end) break;
    if (iso >= tl.start)
      out.push({
        label:
          d.getUTCMonth() === 0
            ? String(d.getUTCFullYear())
            : MONTHS[d.getUTCMonth()],
        at: position(tl, iso),
        minor: d.getUTCMonth() % 3 !== 0,
      });
    d.setUTCMonth(d.getUTCMonth() + 1);
  }
  return out;
}

function Ruler({
  tl,
  date,
  onChange,
}: {
  tl: Timeline;
  date: string;
  onChange: (d: string) => void;
}) {
  const track = useRef<HTMLDivElement>(null);
  const [dragging, setDragging] = useState(false);
  const shown = clampDate(tl, date);
  const at = position(tl, shown);
  const ticks = useMemo(() => monthTicks(tl), [tl]);
  const todayAt = position(tl, tl.today);

  const fromX = (x: number) => {
    const box = track.current?.getBoundingClientRect();
    if (!box) return shown;
    const span =
      (new Date(tl.end).getTime() - new Date(tl.start).getTime()) / 86_400_000;
    const snap = Math.max(2, Math.round((span / box.width) * 10));
    return dateAt(tl, (x - box.left) / box.width, snap);
  };

  const step = (n: number) => onChange(clampDate(tl, addDays(shown, n)));

  return (
    <div className="select-none">
      <div className="relative">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-y-0 right-0"
          style={{ left: LABEL_W }}
        >
          <div
            className="absolute inset-y-0 right-0 bg-[repeating-linear-gradient(135deg,transparent_0_4px,var(--hatch)_4px_5px)]"
            style={{ left: `${todayAt * 100}%` }}
          />
          {tl.changes.map((c) => (
            <div
              key={c}
              className="absolute inset-y-0 border-orange/60 border-l border-dashed"
              style={{ left: `${position(tl, c) * 100}%` }}
            />
          ))}
        </div>

        <ul className="relative space-y-1 py-1">
          {tl.lanes.map((l) => (
            <li key={l.label} className="flex items-center gap-2">
              <span
                title={l.title}
                className="shrink-0 truncate text-[12px] text-ink-soft"
                style={{ width: LABEL_W - 8 }}
              >
                {l.label}
              </span>
              <span className="relative h-3.5 flex-1">
                {l.versions.map((v) => {
                  const a = position(tl, v.from);
                  const b = v.to ? position(tl, addDays(v.to, 1)) : 1;
                  const on = v.from <= shown && (!v.to || v.to >= shown);
                  return (
                    <span
                      key={v.version}
                      className={cn(
                        "absolute inset-y-0 flex items-center overflow-hidden rounded-[4px] pl-1.5 font-semibold text-[10px] text-on-accent transition-opacity duration-[240ms] ease-[var(--ease-out)]",
                        v.to
                          ? "bg-orange"
                          : v.from > tl.start
                            ? "bg-teal"
                            : "bg-series-2",
                        !on && "opacity-45",
                      )}
                      style={{
                        left: `${a * 100}%`,
                        width: `calc(${(b - a) * 100}% - 2px)`,
                      }}
                    >
                      v{v.version}
                    </span>
                  );
                })}
              </span>
            </li>
          ))}
        </ul>

        <div
          ref={track}
          role="slider"
          tabIndex={0}
          aria-label="Data das regras"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(at * 100)}
          aria-valuetext={`Regras de ${dmy(shown)}`}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            setDragging(true);
            onChange(fromX(e.clientX));
          }}
          onPointerMove={(e) => {
            if (dragging) onChange(fromX(e.clientX));
          }}
          onPointerUp={() => setDragging(false)}
          onPointerCancel={() => setDragging(false)}
          onKeyDown={(e) => {
            const delta: Record<string, number> = {
              arrowright: 1,
              arrowup: 1,
              arrowleft: -1,
              arrowdown: -1,
              pageup: 30,
              pagedown: -30,
            };
            const key = e.key.toLowerCase();
            if (key in delta) step(delta[key]);
            else if (key === "home") onChange(tl.start);
            else if (key === "end") onChange(tl.today);
            else return;
            e.preventDefault();
          }}
          className="absolute inset-y-0 right-0 cursor-ew-resize touch-none rounded-[6px] outline-none focus-visible:outline-2 focus-visible:outline-teal focus-visible:outline-offset-2"
          style={{ left: LABEL_W }}
        >
          {/* Agulha por translate (ver VigenciaRuler): caixa da largura da trilha, à esquerda dela */}
          <div
            aria-hidden="true"
            data-drag={dragging || undefined}
            className="ruler-needle pointer-events-none absolute -top-1 -bottom-1 right-full w-full"
            style={{ translate: `${at * 100}% 0` }}
          >
            <div className="absolute inset-y-0 right-0 w-0.5 translate-x-1/2 rounded-full bg-ink">
              <span className="absolute -top-6 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-[6px] bg-inverse px-1.5 py-0.5 font-semibold text-[11px] text-on-inverse tabular-nums">
                {dmy(shown)}
              </span>
            </div>
          </div>
        </div>
      </div>

      <div
        aria-hidden="true"
        className="relative mt-1 h-4"
        style={{ marginLeft: LABEL_W }}
      >
        {ticks.map((t) => (
          <span
            key={`${t.label}-${t.at}`}
            className={cn(
              "absolute text-[10.5px]",
              /^\d/.test(t.label)
                ? "font-semibold text-ink-soft"
                : "text-ink-faint",
              t.minor && "max-sm:hidden",
            )}
            style={{ left: `${t.at * 100}%` }}
          >
            {t.label}
          </span>
        ))}
      </div>
    </div>
  );
}

export function RulesDate({
  docs,
  date,
  today,
  onChange,
  open,
  onOpenChange,
}: {
  docs: CorpusDoc[];
  date: string;
  today: string;
  onChange: (d: string) => void;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const tl = useMemo(
    () => (today ? buildTimeline(docs, today) : null),
    [docs, today],
  );
  const [up, setUp] = useState(true);
  const [shift, setShift] = useState(0);

  useLayoutEffect(() => {
    if (!open || !box.current) return;
    const r = box.current.getBoundingClientRect();
    setUp(r.top > 420 || r.top > window.innerHeight - r.bottom);
    const vw = window.innerWidth;
    const w = Math.min(600, vw - 32);
    setShift(Math.max(16 - r.left, Math.min(0, vw - 16 - r.left - w)));
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const root = document.documentElement;
    root.dataset.sheet = "";
    return () => {
      delete root.dataset.sheet;
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) onOpenChange(false);
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onOpenChange(false);
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", esc);
    };
  }, [open, onOpenChange]);

  if (!tl)
    return (
      <label className="inline-flex h-8 items-center gap-1.5 rounded-full px-2.5 text-[12.5px] text-ink-soft hover:bg-surface-2 pointer-coarse:h-11">
        <Icon name="calendar" size={14} />
        <input
          type="date"
          value={date}
          onChange={(e) => e.target.value && onChange(e.target.value)}
          className="bg-transparent text-ink outline-none"
          aria-label="Data das regras usadas na resposta"
        />
      </label>
    );

  const era = eraOf(tl, date);
  const docsNow = inForce(tl, date);
  const quick = [
    { label: "Hoje", date: tl.today },
    ...tl.changes
      .filter((c) => c <= tl.today)
      .toReversed()
      .flatMap((c) => [
        { label: `Antes de ${dmy(c).slice(0, 5)}`, date: addDays(c, -1) },
        { label: `${dmy(c).slice(0, 5)} · mudança`, date: c },
      ]),
    { label: "Início", date: tl.start },
  ];

  return (
    <div ref={box} data-tour="date" className="relative">
      <button
        type="button"
        onClick={() => onOpenChange(!open)}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label={`Regras de ${dmy(date)}. Mudar a data`}
        title="Data das regras usadas na resposta"
        className="press inline-flex h-8 items-center gap-1.5 rounded-full px-2.5 text-[12.5px] text-ink-soft hover:bg-surface-2 hover:text-ink aria-expanded:bg-surface-2 pointer-coarse:h-11"
      >
        <span
          className={cn("size-[7px] rounded-full transition-colors", DOT[era])}
        />
        <span className="tabular-nums">{dmy(date)}</span>
        <Icon
          name="chevronDown"
          size={13}
          className={cn(
            "transition-transform duration-200",
            open && "rotate-180",
          )}
        />
      </button>

      {/* No celular a régua vira folha de baixo: fundo escurecido que fecha ao tocar */}
      <div
        aria-hidden="true"
        onPointerDown={() => onOpenChange(false)}
        className={cn(
          "fixed inset-0 z-40 bg-scrim transition-opacity duration-200 sm:hidden",
          open ? "opacity-100" : "pointer-events-none opacity-0",
        )}
      />
      <div
        role="dialog"
        aria-label="Escolher a data das regras"
        style={{ "--shift": `${shift}px` } as CSSProperties}
        className={cn(
          "z-50 rounded-t-[22px] border border-border bg-surface p-4 pb-[max(1rem,env(safe-area-inset-bottom))] shadow-[0_24px_48px_-20px_rgb(0_0_0/0.28)] transition-[opacity,translate,scale,display] transition-discrete duration-200 ease-[var(--ease-out)]",
          "max-sm:fixed max-sm:inset-x-0 max-sm:bottom-0 max-sm:max-h-[85dvh] max-sm:overflow-y-auto",
          "sm:absolute sm:left-(--shift) sm:z-30 sm:w-[min(600px,calc(100vw-2rem))] sm:rounded-[16px]",
          up
            ? "sm:bottom-[calc(100%+10px)] sm:origin-bottom-left"
            : "sm:top-[calc(100%+10px)] sm:origin-top-left",
          // Fechado sai do layout (display) para não alargar a página; a saída ainda anima
          open
            ? "translate-y-0 scale-100 opacity-100 max-sm:starting:translate-y-full sm:starting:scale-[0.97] starting:opacity-0"
            : cn(
                "pointer-events-none invisible hidden opacity-0 max-sm:translate-y-full sm:scale-[0.97]",
                up ? "sm:translate-y-1" : "sm:-translate-y-1",
              ),
        )}
      >
        <div className="flex items-baseline justify-between gap-3">
          <p className="font-medium text-[13.5px] text-ink">
            Responder com as regras de
          </p>
          <p className="text-[12px] text-ink-faint max-sm:hidden">
            Arraste a agulha ou use{" "}
            <kbd className="rounded-[4px] border border-border-strong border-b-2 bg-surface px-1 font-semibold text-[10.5px] text-ink-soft">
              ←
            </kbd>{" "}
            <kbd className="rounded-[4px] border border-border-strong border-b-2 bg-surface px-1 font-semibold text-[10.5px] text-ink-soft">
              →
            </kbd>
          </p>
        </div>

        <div className="mt-8">
          <Ruler tl={tl} date={date} onChange={onChange} />
        </div>

        <div className="mt-3 flex flex-wrap gap-1.5">
          {quick.map((q) => (
            <button
              key={q.label}
              type="button"
              onClick={() => onChange(q.date)}
              className={cn(
                "press h-7 rounded-full border px-2.5 text-[12.5px] pointer-coarse:h-11",
                q.date === date
                  ? "border-ink bg-inverse text-on-inverse"
                  : "border-border bg-surface text-ink hover:bg-surface-2",
              )}
            >
              {q.label}
            </button>
          ))}
        </div>

        <div className="mt-3 border-border border-t pt-3">
          <p className="flex items-center gap-2 text-[12.5px] text-ink-soft">
            <span className={cn("size-[7px] rounded-full", DOT[era])} />
            <span>
              {ERA_TEXT[era]}. Em <b className="text-ink">{dmy(date)}</b>{" "}
              {era === "none"
                ? "a Lina não tem documento para responder."
                : "valem:"}
            </span>
          </p>
          {era !== "none" ? (
            <ul className="mt-2 flex flex-wrap gap-1.5">
              {docsNow.map((d) => (
                <li
                  key={`${d.label}-${d.version}`}
                  className={cn(
                    "rounded-full px-2 py-0.5 text-[11.5px]",
                    d.ended
                      ? "bg-orange-soft font-medium text-orange-strong"
                      : d.changed
                        ? "bg-teal-soft font-medium text-teal-strong"
                        : "bg-surface-3 text-ink-soft",
                  )}
                >
                  {d.label} v{d.version}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      </div>
    </div>
  );
}
