import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DateRangePicker } from "./date-range-picker";

const today = "2026-12-04";
const render = (value?: { from: string; to: string }) =>
  renderToStaticMarkup(
    <DateRangePicker value={value} onChange={() => {}} today={today} />,
  );
const cell = (html: string, day: string) =>
  html.match(new RegExp(`<td[^>]*data-day="${day}"[^>]*>`))?.[0] ?? "";

describe("DateRangePicker", () => {
  it("gatilho fechado abre um diálogo; sem período diz 'Qualquer data' e não mostra o limpar", () => {
    const html = render();
    expect(html).toMatch(/aria-haspopup="dialog"[^>]*aria-expanded="false"/);
    expect(html).toContain('role="dialog"');
    expect(html).toContain("Qualquer data");
    expect(html).not.toContain("Limpar período");
  });

  it("grade do mês com rótulo do mês, dias da semana por extenso e roving tabindex no dia ativo", () => {
    const html = render({ from: "2026-11-12", to: "2026-11-18" });
    expect(html).toMatch(
      /<table[^>]*role="grid"[^>]*aria-labelledby="[^"]+-month"/,
    );
    expect(html).toContain("Novembro de 2026");
    expect(html).toContain('abbr="domingo"');
    expect(html.match(/tabindex="0"/g)).toHaveLength(1);
    expect(cell(html, "2026-11-18")).toContain('tabindex="0"');
    expect(cell(html, "2026-11-17")).toContain('tabindex="-1"');
  });

  it("período marcado: aria-selected só dentro dele, data por extenso no aria-label", () => {
    const html = render({ from: "2026-11-12", to: "2026-11-18" });
    for (const d of ["2026-11-12", "2026-11-15", "2026-11-18"])
      expect(cell(html, d)).toContain('aria-selected="true"');
    expect(cell(html, "2026-11-11")).toContain('aria-selected="false"');
    expect(cell(html, "2026-11-19")).toContain('aria-selected="false"');
    expect(cell(html, "2026-11-13")).toContain(
      'aria-label="sexta-feira, 13 de novembro de 2026"',
    );
    expect(html).toContain("Limpar período");
  });

  it("hoje tem aria-current=date e os dias depois dele ficam aria-disabled", () => {
    const html = render();
    expect(cell(html, "2026-12-04")).toContain('aria-current="date"');
    expect(cell(html, "2026-12-05")).toContain('aria-disabled="true"');
    expect(cell(html, "2026-12-03")).not.toContain("aria-disabled");
  });

  it("atalho ativo aparece no gatilho e fica pressionado", () => {
    const html = render({ from: "2026-11-28", to: "2026-12-04" });
    expect(html).toContain("Últimos 7 dias");
    expect(html).toMatch(/aria-pressed="true"[^>]*>7 dias</);
    expect(html).toMatch(/aria-pressed="false"[^>]*>Tudo</);
  });
});
