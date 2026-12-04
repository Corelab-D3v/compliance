import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { Extraction } from "../types";
import { ReadingSummary, SuggestedCheck } from "./file-reading";

const html = (el: Parameters<typeof renderToStaticMarkup>[0]) =>
  renderToStaticMarkup(el).replace(/<!-- -->/g, "");

const ficha: Extraction = {
  status: "lido",
  data: {
    tipoDocumento: "ficha_cadastral",
    campos: {
      nome: "Rafael Mendes",
      endereco: "Alameda dos Cometas, 450 — 00000-202",
      pep: false,
    },
    legivel: true,
    alertas: [],
  },
};
const comprovante: Extraction = {
  status: "lido",
  data: {
    tipoDocumento: "comprovante_endereco",
    campos: { endereco: "Rua do Farol, 88 — 00000-303" },
    legivel: true,
    alertas: [],
  },
};

describe("painel da fila: leitura dos arquivos", () => {
  it("quadro de conferência sugerida mostra cada item com resposta em palavras", () => {
    const out = html(
      createElement(SuggestedCheck, {
        files: [
          { filename: "01-perfil.pdf", extraction: ficha },
          { filename: "05-comprovante.png", extraction: comprovante },
          { filename: "x.pdf", extraction: { status: "pendente", data: null } },
        ],
      }),
    );
    expect(out).toContain('aria-label="Conferência sugerida"');
    expect(out).toContain("Ficha cadastral");
    expect(out).toContain("Endereço da ficha e do comprovante");
    expect(out).toContain("Diverge");
    expect(out).toContain("Declaração de origem dos recursos");
    expect(out).toContain("Não encontrada");
    expect(out).toContain("Fora do quadro por não terem sido lidos: x.pdf.");
    expect(out).not.toMatch(/aprovad|validad/i);
  });

  it("resumo do arquivo lido traz o tipo e os campos", () => {
    const out = html(createElement(ReadingSummary, { extraction: ficha }));
    expect(out).toContain("Lido como");
    expect(out).toContain("Ficha cadastral");
    expect(out).toContain("Rafael Mendes");
    expect(out).toContain("Declarou que não é");
  });

  it("estados sem leitura e arquivo suspeito (sem mostrar o conteúdo)", () => {
    expect(
      html(
        createElement(ReadingSummary, {
          extraction: { status: "pendente", data: null },
        }),
      ),
    ).toContain("Ainda não lido");
    expect(
      html(
        createElement(ReadingSummary, {
          extraction: { status: "ilegivel", data: null },
        }),
      ),
    ).toContain("não conseguiu ler");
    const suspeito = html(
      createElement(ReadingSummary, {
        extraction: {
          status: "lido",
          data: {
            tipoDocumento: "comprovante_endereco",
            legivel: true,
            campos: { endereco: "MARCADOR" },
            alertas: ["instrucao_suspeita"],
          },
        },
      }),
    );
    expect(suspeito).toContain("A Lina ignorou o conteúdo");
    expect(suspeito).not.toContain("MARCADOR");
    // Anexo da equipe: sem leitura, nada
    expect(html(createElement(ReadingSummary, { extraction: null }))).toBe("");
  });
});
