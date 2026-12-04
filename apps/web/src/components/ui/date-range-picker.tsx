"use client";

import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { subscribeRoot } from "@/components/preferences/use-theme";
import { Icon } from "@/components/ui/icon";
import { cn } from "@/lib/cn";
import {
  addMonths,
  type DayRange,
  isDisabled,
  type Locale,
  longDay,
  monthGrid,
  monthLabel,
  moveFocus,
  pickDay,
  presets,
  rangeLabel,
  sameRange,
  weekdays,
} from "@/lib/day-range";

const readLocale = (): Locale =>
  document.documentElement.dataset.lang === "en" ? "en-US" : "pt-BR";

const PRESET_LABEL: Record<string, string> = {
  today: "Hoje",
  "7d": "Últimos 7 dias",
  "30d": "Últimos 30 dias",
};

const chip =
  "press h-7 rounded-full border px-2.5 text-[12.5px] transition-colors pointer-coarse:h-10";

/**
 * Dia único ou período (de–até) de dias de São Paulo, até `today`. Controlado: `onChange(undefined)` = sem período.
 * Primeiro toque marca o início, o segundo fecha o período (o mesmo dia duas vezes, ou "Só este dia", = dia único).
 * No celular abre como folha de baixo, como a data das regras no chat.
 */
export function DateRangePicker({
  value,
  onChange,
  today,
  pending = false,
  className,
}: {
  value?: DayRange;
  onChange: (range: DayRange | undefined) => void;
  /** Hoje em São Paulo (AAAA-MM-DD), vindo do servidor. */
  today: string;
  /** Navegação em andamento depois de escolher. */
  pending?: boolean;
  className?: string;
}) {
  const locale = useSyncExternalStore<Locale>(
    subscribeRoot,
    readLocale,
    () => "pt-BR",
  );
  const [open, setOpen] = useState(false);
  const [focus, setFocus] = useState(value?.to ?? today);
  const [anchor, setAnchor] = useState<string>();
  const [hover, setHover] = useState<string>();
  const [alignRight, setAlignRight] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const grid = useRef<HTMLTableElement>(null);
  const wantFocus = useRef(false);
  const id = useId();

  const close = (refocus: boolean) => {
    setOpen(false);
    setAnchor(undefined);
    setHover(undefined);
    if (refocus) trigger.current?.focus();
  };

  const commit = (range: DayRange | undefined) => {
    close(true);
    if (!sameRange(range, value)) onChange(range);
  };

  const choose = (day: string) => {
    if (isDisabled(day, today, anchor)) return;
    setFocus(day);
    const r = pickDay(anchor, day);
    if ("anchor" in r) setAnchor(r.anchor);
    else commit(r.done);
  };

  // Leva o foco ao dia ativo depois de abrir ou de uma tecla (roving tabindex)
  useEffect(() => {
    if (!open || !wantFocus.current) return;
    wantFocus.current = false;
    grid.current
      ?.querySelector<HTMLElement>(`[data-day="${focus}"]`)
      ?.focus({ preventScroll: true });
  }, [open, focus]);

  useLayoutEffect(() => {
    if (!open || !box.current) return;
    const r = box.current.getBoundingClientRect();
    setAlignRight(r.left + 340 > window.innerWidth - 16);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) close(false);
    };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  });

  const quick = presets(today);
  const active = quick.find((p) => sameRange(p.range, value));
  const shown = anchor
    ? [anchor, hover ?? focus].toSorted() // prévia enquanto escolhe o último dia
    : value
      ? [value.from, value.to]
      : undefined;
  const [lo, hi] = shown ?? [];
  const month = focus.slice(0, 7);
  const days = weekdays(locale);

  return (
    <div ref={box} className={cn("relative inline-flex", className)}>
      <div className="inline-flex items-center">
        <button
          ref={trigger}
          type="button"
          aria-haspopup="dialog"
          aria-expanded={open}
          aria-controls={`${id}-dialog`}
          aria-busy={pending || undefined}
          onClick={() => {
            if (open) return close(false);
            setFocus(value?.to ?? today);
            wantFocus.current = true;
            setOpen(true);
          }}
          className={cn(
            "press inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-[13px] transition-[color,background-color,border-color,opacity] duration-150 pointer-coarse:h-10",
            value
              ? "border-teal/25 bg-teal-soft text-teal-strong"
              : "border-border bg-surface text-ink-soft hover:border-border-strong hover:text-ink",
            open && !value && "border-border-strong text-ink",
            pending && "opacity-60",
          )}
        >
          <Icon name="calendar" size={14} />
          <span className="sr-only">Período:</span>
          {active ? (
            <span>{PRESET_LABEL[active.key]}</span>
          ) : value ? (
            <span translate="no" className="tabular-nums">
              {rangeLabel(value, today, locale)}
            </span>
          ) : (
            <span>Qualquer data</span>
          )}
          <Icon
            name="chevronDown"
            size={13}
            className={cn(
              "opacity-70 transition-transform duration-200 ease-[var(--ease-out)]",
              open && "rotate-180",
            )}
          />
        </button>
        {value ? (
          <button
            type="button"
            onClick={() => onChange(undefined)}
            aria-label="Limpar período"
            title="Limpar período"
            className="press ml-1 grid size-8 place-items-center rounded-full text-ink-soft transition-colors hover:bg-surface-2 hover:text-ink pointer-coarse:size-10"
          >
            <Icon name="close" size={14} />
          </button>
        ) : null}
      </div>

      {/* No celular vira folha de baixo: fundo escurecido que fecha ao tocar */}
      <div
        aria-hidden="true"
        onPointerDown={() => close(false)}
        className={cn(
          "fixed inset-0 z-40 bg-scrim transition-opacity duration-200 sm:hidden",
          open ? "opacity-100" : "pointer-events-none opacity-0",
        )}
      />
      <div
        id={`${id}-dialog`}
        role="dialog"
        aria-label="Escolher período"
        onKeyDown={(e) => {
          if (e.key !== "Escape") return;
          e.stopPropagation();
          close(true);
        }}
        onBlur={(e) => {
          // Tab para fora do quadro fecha (clique fora já fecha pelo pointerdown)
          if (e.relatedTarget && !box.current?.contains(e.relatedTarget))
            close(false);
        }}
        className={cn(
          "z-50 border border-border bg-surface p-4 shadow-[0_24px_48px_-20px_rgb(0_0_0/0.28)] transition-[opacity,translate,scale,display] transition-discrete duration-200 ease-[var(--ease-out)] motion-reduce:transition-opacity",
          "max-sm:fixed max-sm:inset-x-0 max-sm:bottom-0 max-sm:max-h-[90dvh] max-sm:overflow-y-auto max-sm:rounded-t-[22px] max-sm:pb-[max(1rem,env(safe-area-inset-bottom))]",
          "sm:absolute sm:top-[calc(100%+8px)] sm:z-30 sm:w-[324px] sm:rounded-[16px]",
          alignRight
            ? "sm:right-0 sm:origin-top-right"
            : "sm:left-0 sm:origin-top-left",
          // Fechado sai do layout (display) para não alargar a página; a saída ainda anima
          open
            ? "translate-y-0 scale-100 opacity-100 max-sm:starting:translate-y-full sm:starting:scale-[0.97] starting:opacity-0"
            : "pointer-events-none invisible hidden opacity-0 max-sm:translate-y-full sm:-translate-y-1 sm:scale-[0.97]",
        )}
      >
        <div className="flex items-center justify-between gap-3">
          <p className="font-medium text-[13.5px] text-ink">
            Mostrar o que chegou em
          </p>
          <button
            type="button"
            onClick={() => close(true)}
            aria-label="Fechar"
            className="press -mr-1.5 grid size-10 place-items-center rounded-full text-ink-soft hover:bg-surface-2 sm:hidden"
          >
            <Icon name="close" size={16} />
          </button>
        </div>

        <div className="mt-2.5 flex flex-wrap gap-1.5">
          {[...quick, { key: "all", label: "Tudo", range: undefined }].map(
            (p) => {
              const on = p.range ? p === active : !value;
              return (
                <button
                  key={p.key}
                  type="button"
                  aria-pressed={on}
                  onClick={() => commit(p.range)}
                  className={cn(
                    chip,
                    on
                      ? "border-ink bg-inverse text-on-inverse"
                      : "border-border bg-surface text-ink hover:bg-surface-2",
                  )}
                >
                  {p.label}
                </button>
              );
            },
          )}
        </div>

        <div className="mt-4 flex items-center justify-between">
          <button
            type="button"
            aria-label="Mês anterior"
            onClick={() => setFocus(addMonths(focus, -1))}
            className="press grid size-8 place-items-center rounded-full text-ink-soft transition-colors hover:bg-surface-2 hover:text-ink pointer-coarse:size-10"
          >
            <Icon name="chevronDown" size={15} className="rotate-90" />
          </button>
          <p
            id={`${id}-month`}
            aria-live="polite"
            translate="no"
            className="font-medium text-[14px] text-ink"
          >
            {monthLabel(focus, locale)}
          </p>
          <button
            type="button"
            aria-label="Próximo mês"
            disabled={month >= today.slice(0, 7)}
            onClick={() => {
              const next = addMonths(focus, 1);
              setFocus(next > today ? today : next);
            }}
            className="press grid size-8 place-items-center rounded-full text-ink-soft transition-colors hover:bg-surface-2 hover:text-ink disabled:pointer-events-none disabled:opacity-30 pointer-coarse:size-10"
          >
            <Icon name="chevronDown" size={15} className="-rotate-90" />
          </button>
        </div>

        <table
          ref={grid}
          // biome-ignore lint/a11y/noNoninteractiveElementToInteractiveRole: tabela com role=grid é o padrão APG de date picker
          role="grid"
          aria-labelledby={`${id}-month`}
          translate="no"
          onPointerLeave={() => setHover(undefined)}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              choose(focus);
              return;
            }
            const next = moveFocus(focus, e.key, e.shiftKey, today);
            if (!next) return;
            e.preventDefault();
            wantFocus.current = true;
            setFocus(next);
          }}
          className="mt-1.5 w-full table-fixed border-collapse"
        >
          <thead>
            <tr>
              {days.map((d) => (
                <th
                  key={d.long}
                  scope="col"
                  abbr={d.long}
                  className="h-7 p-0 font-normal text-[11.5px] text-ink-faint uppercase"
                >
                  {d.short}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {monthGrid(focus).map((week) => (
              <tr key={week.find(Boolean)}>
                {week.map((day, i) => {
                  if (!day)
                    // biome-ignore lint/suspicious/noArrayIndexKey: casa vazia, fixa por posição
                    return <td key={i} className="p-0" />;
                  const off = isDisabled(day, today, anchor);
                  const edge = day === lo || day === hi;
                  const inside = lo !== undefined && day >= lo && day <= hi;
                  const band = inside && lo !== hi;
                  return (
                    // biome-ignore lint/a11y/useKeyWithClickEvents: o teclado é tratado na grade (roving tabindex do padrão APG)
                    // biome-ignore lint/a11y/useAriaPropsSupportedByRole: dentro de role=grid a célula é gridcell, que aceita aria-selected
                    <td
                      key={day}
                      data-day={day}
                      tabIndex={day === focus ? 0 : -1}
                      aria-selected={!anchor && inside}
                      aria-disabled={off || undefined}
                      aria-current={day === today ? "date" : undefined}
                      aria-label={longDay(day, locale)}
                      onClick={() => choose(day)}
                      onPointerEnter={() => anchor && !off && setHover(day)}
                      className={cn(
                        "group relative h-10 p-0 outline-none pointer-coarse:h-11",
                        off ? "cursor-default" : "cursor-pointer",
                      )}
                    >
                      {band ? (
                        <span
                          aria-hidden="true"
                          className={cn(
                            "absolute inset-y-1 bg-teal-soft",
                            day === lo ? "left-1/2" : "left-0",
                            day === hi ? "right-1/2" : "right-0",
                          )}
                        />
                      ) : null}
                      <span
                        aria-hidden="true"
                        className={cn(
                          "relative mx-auto grid size-9 place-items-center rounded-full text-[13px] tabular-nums transition-colors duration-150 group-focus-visible:outline-2 group-focus-visible:outline-teal group-focus-visible:outline-offset-1",
                          edge
                            ? "bg-teal-strong font-semibold text-on-accent"
                            : inside
                              ? "text-teal-strong"
                              : off
                                ? "text-ink-faint opacity-45"
                                : "text-ink group-hover:bg-surface-2",
                        )}
                      >
                        {Number(day.slice(8))}
                        {day === today ? (
                          <span
                            className={cn(
                              "absolute bottom-1 size-1 rounded-full",
                              edge ? "bg-on-accent" : "bg-teal",
                            )}
                          />
                        ) : null}
                      </span>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>

        <div className="mt-3 flex min-h-10 items-center justify-between gap-3 border-border border-t pt-3">
          <p aria-live="polite" className="text-[12.5px] text-ink-soft">
            {anchor ? (
              <>
                De{" "}
                <b translate="no" className="font-medium text-ink">
                  {rangeLabel({ from: anchor, to: anchor }, today, locale)}
                </b>{" "}
                até o dia que você tocar.
              </>
            ) : (
              "Toque no primeiro e no último dia."
            )}
          </p>
          {anchor ? (
            <button
              type="button"
              onClick={() => commit({ from: anchor, to: anchor })}
              className="press h-8 shrink-0 rounded-full bg-teal-strong px-3 font-medium text-[12.5px] text-on-accent pointer-coarse:h-10"
            >
              Só este dia
            </button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
