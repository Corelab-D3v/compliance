import { describe, expect, it } from "vitest";
import type { CorpusDoc } from "../types";
import {
  addDays,
  buildTimeline,
  dateAt,
  eraOf,
  familyLabel,
  inForce,
  position,
} from "./rules-timeline";

const doc = (
  title: string,
  version: string,
  validFrom: string,
  validTo: string | null,
): CorpusDoc => ({
  filename: `${title}.md`,
  title,
  version,
  validFrom,
  validTo,
  text: "",
});

const DOCS = [
  doc("Regulamento da Estrutura Horizonte", "1.1", "2026-01-01", "2026-09-30"),
  doc("Regulamento da Estrutura Horizonte", "2.1", "2026-10-01", null),
  doc("Perguntas frequentes da Estrutura Horizonte", "1.1", "2026-10-01", null),
  doc("Tabela de taxas da Estrutura Horizonte", "1.1", "2026-01-01", null),
];
const tl = buildTimeline(DOCS, "2026-12-04");

describe("rules timeline", () => {
  it("monta as faixas com o regulamento primeiro e acha a mudança", () => {
    expect(tl?.start).toBe("2026-01-01");
    expect(tl?.changes).toEqual(["2026-10-01"]);
    expect(tl?.lanes[0].label).toBe("Regulamento");
    expect(tl?.end).toBe("2027-01-31");
  });

  it("diz a fase da data", () => {
    if (!tl) throw new Error("sem régua");
    expect(eraOf(tl, "2025-12-31")).toBe("none");
    expect(eraOf(tl, "2026-09-30")).toBe("old");
    expect(eraOf(tl, "2026-10-01")).toBe("current");
    expect(eraOf(tl, "2026-12-05")).toBe("future");
  });

  it("lista o que vale no dia, e no futuro o que vale hoje", () => {
    if (!tl) throw new Error("sem régua");
    const old = inForce(tl, "2026-09-30").map(
      (d) => `${d.label} v${d.version}`,
    );
    expect(old).toEqual(["Regulamento v1.1", "Tabela de taxas v1.1"]);
    expect(inForce(tl, "2027-01-10")).toEqual(inForce(tl, "2026-12-04"));
  });

  it("gruda na data de mudança quando a agulha chega perto", () => {
    if (!tl) throw new Error("sem régua");
    const f = position(tl, addDays("2026-10-01", 2));
    expect(dateAt(tl, f, 3)).toBe("2026-10-01");
    expect(dateAt(tl, f)).toBe("2026-10-03");
  });

  it("encurta os nomes dos documentos", () => {
    expect(
      familyLabel("Política de perfil do investidor da Estrutura Horizonte"),
    ).toBe("Perfil do investidor");
    expect(
      familyLabel(
        "Política de comunicações e canais de atendimento da Estrutura Horizonte",
      ),
    ).toBe("Comunicações");
  });
});
