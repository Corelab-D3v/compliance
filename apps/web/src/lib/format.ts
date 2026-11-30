const TZ = "America/Sao_Paulo";

/** Dia no fuso de São Paulo, como "2026-11-30". */
export const dayKey = (iso: string) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date(iso));

export const shortDay = (iso: string) =>
  new Intl.DateTimeFormat("pt-BR", {
    timeZone: TZ,
    day: "2-digit",
    month: "2-digit",
  }).format(new Date(iso));

export const dateBR = (iso: string) =>
  new Intl.DateTimeFormat("pt-BR", {
    timeZone: TZ,
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(new Date(iso));

export const timeBR = (iso: string) =>
  new Intl.DateTimeFormat("pt-BR", {
    timeZone: TZ,
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(iso));

/** "há 10 min", "há 2 h", "há 3 dias". */
export function ago(iso: string, now: number) {
  const mins = Math.max(1, Math.round((now - Date.parse(iso)) / 60000));
  if (mins < 60) return `há ${mins} min`;
  const h = Math.round(mins / 60);
  if (h < 48) return `há ${h} h`;
  return `há ${Math.round(h / 24)} dias`;
}

export const pct = (ok: number, total: number) =>
  total ? (ok / total) * 100 : 0;

export const norm = (s: string) => s.normalize("NFC");
