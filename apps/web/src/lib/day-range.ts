import { z } from "zod";

/** Período de dias de São Paulo, AAAA-MM-DD, inclusivo (dia único: from = to). */
export type DayRange = { from: string; to: string };

const DAY = 86_400_000;
/** Mesmo teto da API (from/to em /handoff, /interaction, /incident). */
export const MAX_SPAN_DAYS = 366;

const ms = (day: string) => Date.parse(`${day}T00:00:00Z`);
const iso = (t: number) => new Date(t).toISOString().slice(0, 10);

export const addDays = (day: string, n: number) => iso(ms(day) + n * DAY);
export const daysBetween = (a: string, b: string) =>
  Math.round((ms(b) - ms(a)) / DAY);

/** Mesmo dia `n` meses depois; 31/01 + 1 mês vira o último dia de fevereiro. */
export function addMonths(day: string, n: number) {
  const [y, m, d] = day.split("-").map(Number);
  const first = new Date(Date.UTC(y, m - 1 + n, 1));
  const last = new Date(
    Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0),
  ).getUTCDate();
  first.setUTCDate(Math.min(d, last));
  return iso(first.getTime());
}

/** 0 = domingo (a semana do calendário começa no domingo em pt-BR e en-US). */
export const weekday = (day: string) => new Date(ms(day)).getUTCDay();

/** Semanas do mês de `day`: 7 casas por linha, null fora do mês. */
export function monthGrid(day: string): (string | null)[][] {
  const first = `${day.slice(0, 7)}-01`;
  const len = daysBetween(first, addMonths(first, 1));
  const cells: (string | null)[] = [
    ...Array.from({ length: weekday(first) }, () => null),
    ...Array.from({ length: len }, (_, i) => addDays(first, i)),
  ];
  while (cells.length % 7) cells.push(null);
  return Array.from({ length: cells.length / 7 }, (_, w) =>
    cells.slice(w * 7, w * 7 + 7),
  );
}

const ordered = (a: string, b: string): DayRange =>
  a <= b ? { from: a, to: b } : { from: b, to: a };

/** Atalhos: 7 dias = hoje e os 6 anteriores. */
export function presets(today: string) {
  return [
    { key: "today", label: "Hoje", range: { from: today, to: today } },
    {
      key: "7d",
      label: "7 dias",
      range: { from: addDays(today, -6), to: today },
    },
    {
      key: "30d",
      label: "30 dias",
      range: { from: addDays(today, -29), to: today },
    },
  ] as const;
}

export const sameRange = (a?: DayRange, b?: DayRange) =>
  a?.from === b?.from && a?.to === b?.to;

/**
 * Teclado da grade (padrão APG de date picker): setas ±1/±7 dias, PageUp/PageDown ±1 mês
 * (Shift: ±1 ano), Home/End início/fim da semana. Nunca passa de `max` (hoje). null = tecla de fora.
 */
export function moveFocus(
  day: string,
  key: string,
  shift: boolean,
  max: string,
): string | null {
  let to: string;
  switch (key) {
    case "ArrowLeft":
      to = addDays(day, -1);
      break;
    case "ArrowRight":
      to = addDays(day, 1);
      break;
    case "ArrowUp":
      to = addDays(day, -7);
      break;
    case "ArrowDown":
      to = addDays(day, 7);
      break;
    case "PageUp":
      to = addMonths(day, shift ? -12 : -1);
      break;
    case "PageDown":
      to = addMonths(day, shift ? 12 : 1);
      break;
    case "Home":
      to = addDays(day, -weekday(day));
      break;
    case "End":
      to = addDays(day, 6 - weekday(day));
      break;
    default:
      return null;
  }
  return to > max ? max : to;
}

/** Fora do alcance: depois de hoje ou, com o primeiro dia marcado, além do teto do período. */
export const isDisabled = (day: string, max: string, anchor?: string) =>
  day > max ||
  (anchor !== undefined && Math.abs(daysBetween(anchor, day)) > MAX_SPAN_DAYS);

/** Primeiro toque marca o início; o segundo fecha o período (em qualquer ordem; o mesmo dia = dia único). */
export function pickDay(
  anchor: string | undefined,
  day: string,
): { anchor: string } | { done: DayRange } {
  return anchor === undefined
    ? { anchor: day }
    : { done: ordered(anchor, day) };
}

const Day = z.iso.date();
const UrlRange = z
  .object({ de: Day, ate: Day.optional() })
  .transform(({ de, ate }) => ({ from: de, to: ate ?? de }))
  .refine((r) => r.from <= r.to && daysBetween(r.from, r.to) <= MAX_SPAN_DAYS);

/** `?de=&ate=` da URL; inválido vira "sem período" (nunca chega à API e nunca dá 400). */
export function parseRange(sp: Record<string, string | string[] | undefined>) {
  return UrlRange.safeParse({ de: sp.de, ate: sp.ate || undefined }).data;
}

/** Parâmetros da URL para manter o período nos links da lista. */
export const rangeParams = (r?: DayRange): Record<string, string> =>
  r ? { de: r.from, ate: r.to } : {};

/** Parâmetros da API (from/to). */
export const rangeApi = (r?: DayRange): Record<string, string> =>
  r ? { from: r.from, to: r.to } : {};

export type Locale = "pt-BR" | "en-US";

const at = (day: string) => new Date(`${day}T12:00:00Z`);
const fmt = (locale: Locale, o: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat(locale, { timeZone: "UTC", ...o });

/** "12 – 18 de nov." / "Nov 12 – 18"; com o ano só quando não é o ano de hoje. */
export function rangeLabel(r: DayRange, today: string, locale: Locale) {
  const f = fmt(locale, {
    day: "numeric",
    month: "short",
    year:
      r.from.slice(0, 4) === today.slice(0, 4) &&
      r.to.slice(0, 4) === today.slice(0, 4)
        ? undefined
        : "numeric",
  });
  return r.from === r.to
    ? f.format(at(r.from))
    : f.formatRange(at(r.from), at(r.to));
}

/** Data por extenso para leitor de tela: "sexta-feira, 4 de dezembro de 2026". */
export const longDay = (day: string, locale: Locale) =>
  fmt(locale, {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(at(day));

export function monthLabel(day: string, locale: Locale) {
  const s = fmt(locale, { month: "long", year: "numeric" }).format(at(day));
  return s[0].toUpperCase() + s.slice(1);
}

/** Iniciais e nomes dos dias da semana, de domingo a sábado. */
export function weekdays(locale: Locale) {
  const sunday = "2026-11-01";
  return Array.from({ length: 7 }, (_, i) => {
    const d = at(addDays(sunday, i));
    return {
      short: fmt(locale, { weekday: "narrow" }).format(d),
      long: fmt(locale, { weekday: "long" }).format(d),
    };
  });
}
