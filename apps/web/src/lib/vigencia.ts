export type VersionRef = {
  id: string;
  title: string;
  filename: string;
  version: string;
  validFrom: string;
  validTo: string | null;
  active?: boolean;
};

export type Vigencia = "vigente" | "futuro" | "encerrado" | "desativado";

/** Mesma regra do assistente: vale do validFrom até o validTo, inclusive. */
export function vigenciaOf(d: VersionRef, date: string): Vigencia {
  if (d.active === false) return "desativado";
  if (d.validFrom > date) return "futuro";
  if (d.validTo && d.validTo < date) return "encerrado";
  return "vigente";
}

/** As versões que valiam numa data, uma por título. */
export const inForce = <T extends VersionRef>(docs: T[], date: string) =>
  docs.filter((d) => vigenciaOf(d, date) === "vigente");

/** Agrupa por título, versões em ordem de vigência. */
export function byTitle<T extends VersionRef>(docs: T[]) {
  const groups = new Map<string, T[]>();
  for (const d of docs)
    groups.set(d.title, [...(groups.get(d.title) ?? []), d]);
  return [...groups.values()].map((v) =>
    v.toSorted((a, b) => a.validFrom.localeCompare(b.validFrom)),
  );
}

/** "2026-09-15" → "15/09/2026", como sai no carimbo e na bobina. */
export const dmy = (iso: string) =>
  iso.slice(0, 10).split("-").reverse().join("/");
