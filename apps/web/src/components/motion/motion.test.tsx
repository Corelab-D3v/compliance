import { readFileSync } from "node:fs";
import path from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DecisionChip } from "@/components/ui/decision-chip";
import { CountUp } from "./count-up";

const css = readFileSync(
  path.resolve(import.meta.dirname, "../../app/globals.css"),
  "utf8",
);

/** Corpo de cada `@media (...) { ... }` com a condição dada, contando as chaves. */
function mediaBlocks(query: string) {
  const out: string[] = [];
  let at = css.indexOf(`@media (${query})`);
  while (at >= 0) {
    let i = css.indexOf("{", at) + 1;
    const start = i;
    for (let depth = 1; depth; i++) {
      if (css[i] === "{") depth++;
      else if (css[i] === "}") depth--;
    }
    out.push(css.slice(start, i - 1));
    at = css.indexOf(`@media (${query})`, i);
  }
  return out;
}

const rule = (selector: string) =>
  css.match(
    new RegExp(`\\n${selector.replace(/[.[\]()]/g, "\\$&")} \\{([^}]*)\\}`),
  )?.[1] ?? "";

// Adornos novos: com movimento reduzido a regra global encurta tudo para 1 ms e sem atraso,
// então cada um precisa terminar no estado final (fill "both") para aparecer pronto.
const ADORNOS = [
  ".cite-pulse::after",
  ".decision-draw",
  ".decision-slide",
  ".decision-settle",
  ".fade-up",
  ".team-arrive",
  ".bar-grow",
  ".hl-box::before",
  ".hl-mark",
];

describe("movimento reduzido", () => {
  const reduce = mediaBlocks("prefers-reduced-motion: reduce").join("\n");

  it("a regra global leva animações e transições ao estado final, sem atraso", () => {
    expect(reduce).toContain("animation-duration: 1ms !important");
    expect(reduce).toContain("animation-delay: 0ms !important");
    expect(reduce).toContain("animation-iteration-count: 1 !important");
    expect(reduce).toContain("transition-duration: 1ms !important");
  });

  it.each(ADORNOS)("%s termina no estado final (fill both)", (sel) => {
    expect(rule(sel)).toMatch(/animation:[^;]*\bboth\b/);
  });

  it("estado escondido das barras só existe com movimento liberado", () => {
    const wait = '[data-reveal="grow"][data-reveal-state="wait"] .bar-grow';
    const free = mediaBlocks("prefers-reduced-motion: no-preference").join(
      "\n",
    );
    expect(free).toContain(wait);
    expect(css.split(wait)).toHaveLength(2);
    // e o reveal genérico (sobe + some) não pega o gráfico inteiro
    expect(free).toContain(
      ':not([data-reveal="stagger"], [data-reveal="grow"])',
    );
  });

  it("a agulha da régua só usa translate e para de deslizar durante o arrasto", () => {
    expect(rule(".ruler-needle")).toContain("transition: translate");
    expect(rule(".ruler-needle[data-drag]")).toContain("transition: none");
  });
});

describe("DecisionChip", () => {
  it("sem animate, o selo é o mesmo de sempre (as outras telas não mudam)", () => {
    const html = renderToStaticMarkup(<DecisionChip action="responder" />);
    expect(html).toContain("Respondeu com fonte");
    expect(html).not.toContain("decision-");
  });

  it("com animate, só o ícone anima e o texto não muda", () => {
    const cases = [
      ["responder", "decision-draw", "Respondeu com fonte"],
      ["abster_e_encaminhar", "decision-slide", "Encaminhou à equipe"],
      ["manter_fontes", "decision-settle", "Recusou a instrução"],
    ] as const;
    for (const [action, cls, label] of cases) {
      const html = renderToStaticMarkup(
        <DecisionChip action={action} animate />,
      );
      expect(html).toContain(cls);
      expect(html).toContain(label);
    }
  });
});

describe("CountUp", () => {
  it("o HTML do servidor já traz o valor final (sem JS ou com movimento reduzido, nada conta)", () => {
    expect(renderToStaticMarkup(<CountUp value={41} />)).toContain(">41<");
    expect(
      renderToStaticMarkup(<CountUp value={3.84} decimals={1} />),
    ).toContain(">3,8<");
  });
});
