import type { CorpusDoc } from "../types";

const DAY = 86_400_000;
const ms = (iso: string) => Date.parse(`${iso}T00:00:00Z`);
export const isoOf = (t: number) => new Date(t).toISOString().slice(0, 10);
export const addDays = (iso: string, n: number) => isoOf(ms(iso) + n * DAY);
export const dmy = (iso: string) => iso.split("-").reverse().join("/");

export const familyLabel = (title: string) => {
  const t = title
    .replace(/\s+—.*$/, "")
    .replace(/\s+da Estrutura Horizonte$/i, "")
    .replace(/^Política (de|do|da)\s+/i, "")
    .replace(/\s+e canais de atendimento$/i, "");
  return t.charAt(0).toUpperCase() + t.slice(1);
};

export type Lane = {
  label: string;
  title: string;
  versions: {
    version: string;
    from: string;
    to: string | null;
  }[];
};

export type Timeline = {
  start: string;
  end: string;
  today: string;
  changes: string[];
  lanes: Lane[];
};

export function buildTimeline(
  docs: CorpusDoc[],
  today: string,
): Timeline | null {
  if (docs.length === 0) return null;
  const byTitle = new Map<string, Lane>();
  for (const d of docs) {
    const label = familyLabel(d.title);
    const lane = byTitle.get(label) ?? { label, title: d.title, versions: [] };
    lane.versions.push({
      version: d.version,
      from: d.validFrom,
      to: d.validTo,
    });
    byTitle.set(label, lane);
  }
  const lanes = [...byTitle.values()]
    .map((l) => ({
      ...l,
      versions: l.versions.toSorted((a, b) => a.from.localeCompare(b.from)),
    }))
    .toSorted(
      (a, b) =>
        b.versions.length - a.versions.length ||
        a.label.localeCompare(b.label, "pt-BR"),
    );
  const start = docs.map((d) => d.validFrom).toSorted()[0];
  const changes = [
    ...new Set(docs.map((d) => d.validFrom).filter((f) => f > start)),
  ].toSorted();
  const last = [today, ...changes].toSorted().at(-1) ?? today;
  const next = new Date(ms(last));
  const end = isoOf(Date.UTC(next.getUTCFullYear(), next.getUTCMonth() + 2, 0));
  return { start, end, today, changes, lanes };
}

export const position = (tl: Timeline, iso: string) =>
  Math.min(
    1,
    Math.max(0, (ms(iso) - ms(tl.start)) / (ms(tl.end) - ms(tl.start))),
  );

export function dateAt(tl: Timeline, f: number, snapDays = 0) {
  const span = (ms(tl.end) - ms(tl.start)) / DAY;
  const iso = addDays(tl.start, Math.round(Math.min(1, Math.max(0, f)) * span));
  if (!snapDays) return iso;
  const near = [
    ...tl.changes,
    ...tl.changes.map((c) => addDays(c, -1)),
    tl.today,
  ]
    .map((c) => ({ c, d: Math.abs(ms(c) - ms(iso)) / DAY }))
    .filter((x) => x.d <= snapDays)
    .toSorted((a, b) => a.d - b.d)[0];
  return near ? near.c : iso;
}

export const clampDate = (tl: Timeline, iso: string) =>
  iso < tl.start ? tl.start : iso > tl.end ? tl.end : iso;

export type Era = "none" | "old" | "current" | "future";

export function eraOf(tl: Timeline, iso: string): Era {
  if (iso < tl.start) return "none";
  if (iso > tl.today) return "future";
  const lastChange = tl.changes.filter((c) => c <= tl.today).at(-1);
  return lastChange && iso < lastChange ? "old" : "current";
}

export function inForce(tl: Timeline, iso: string) {
  const at = iso > tl.today ? tl.today : iso;
  return tl.lanes.flatMap((l) =>
    l.versions
      .filter((v) => v.from <= at && (!v.to || v.to >= at))
      .map((v) => ({
        label: l.label,
        version: v.version,
        ended: v.to !== null,
        changed: v.from > tl.start,
      })),
  );
}
