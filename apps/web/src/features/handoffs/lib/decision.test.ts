import { describe, expect, it } from "vitest";
import { DECIDABLE, decisionMessage, missingFromCheck } from "./decision";
import { suggestedCheck } from "./suggested-check";

const lido = (
  tipoDocumento: "ficha_cadastral" | "comprovante_endereco",
  endereco: string,
) => ({
  filename: `${tipoDocumento}.pdf`,
  extraction: {
    status: "lido" as const,
    data: {
      tipoDocumento,
      campos: { endereco },
      legivel: true,
      alertas: [],
    },
  },
});

describe("decisão de cadastro", () => {
  it("só dossiê completo, divergência e dependência de documento pedem decisão", () => {
    expect([...DECIDABLE].sort()).toEqual([
      "depende_documento",
      "divergencia",
      "dossie_completo",
    ]);
  });

  it("complementação lista o que falta a partir da conferência sugerida", () => {
    const { rows } = suggestedCheck([
      lido("ficha_cadastral", "Rua A, 1"),
      lido("comprovante_endereco", "Rua B, 2"),
    ]);
    const missing = missingFromCheck(rows);
    expect(missing).toEqual([
      "Declaração de origem dos recursos",
      "Comprovante de endereço com o mesmo endereço da ficha cadastral",
    ]);
    expect(decisionMessage("complementacao", missing)).toBe(
      "Conferimos seus documentos e, para seguir com o cadastro, precisamos que você envie pelo clipe do chat:\n- Declaração de origem dos recursos\n- Comprovante de endereço com o mesmo endereço da ficha cadastral",
    );
  });

  it("sem nada apontado, a complementação deixa um item para a equipe escrever", () => {
    expect(decisionMessage("complementacao", [])).toMatch(/chat:\n- $/);
  });

  it("aprovado fala da equipe; recusado pede contato", () => {
    expect(decisionMessage("aprovado", [])).toBe(
      "Conferimos seus documentos e seu cadastro foi aprovado pela equipe.",
    );
    expect(decisionMessage("recusado", [])).toMatch(/Fale com a equipe/);
  });
});
