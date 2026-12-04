import { describe, expect, it } from "vitest";
import type { ExtractedData, Extraction } from "../types";
import { sameAddress, suggestedCheck } from "./suggested-check";

const read = (
  tipoDocumento: ExtractedData["tipoDocumento"],
  campos: ExtractedData["campos"] = {},
  alertas: ExtractedData["alertas"] = [],
): Extraction => ({
  status: "lido",
  data: { tipoDocumento, campos, legivel: true, alertas },
});
const row = (r: ReturnType<typeof suggestedCheck>, key: string) =>
  r.rows.find((x) => x.key === key);

// Rafael (persona): endereço do comprovante diferente do cadastro
const rafael = [
  {
    filename: "01-perfil.pdf",
    extraction: read("ficha_cadastral", {
      endereco: "Alameda dos Cometas Inventados, 450, casa 2 — CEP 00000-202",
      pep: false,
    }),
  },
  {
    filename: "03-origem.pdf",
    extraction: read("declaracao_origem", {
      valores: [
        { descricao: "aporte", valor: 150000, moeda: "BRL" },
        { descricao: "aporte estimado", valor: 30000, moeda: "USD" },
      ],
    }),
  },
  {
    filename: "05-comprovante.png",
    extraction: read("comprovante_endereco", {
      endereco: "Rua do Farol Imaginário, 88, apto 1201 — CEP 00000-303",
    }),
  },
];

// Beatriz (persona): aporte acima de US$ 50 mil com uma parcela sem evidência
const beatriz = [
  {
    filename: "01-perfil.pdf",
    extraction: read("ficha_cadastral", {
      endereco: "Rua X, 1 — CEP 00000-404",
      pep: false,
    }),
  },
  { filename: "02-financeira.pdf", extraction: read("declaracao_financeira") },
  {
    filename: "03-origem.pdf",
    extraction: read("declaracao_origem", {
      valores: [{ descricao: "aporte estimado", valor: 60000, moeda: "USD" }],
      parcelasSemEvidencia: [
        { descricao: "consultoria de 2025", valor: 15000, moeda: "BRL" },
      ],
    }),
  },
  {
    filename: "05-comprovante.png",
    extraction: read("comprovante_endereco", {
      endereco: "Rua X, n. 1, CEP 00000404",
    }),
  },
];

describe("suggestedCheck", () => {
  it("Rafael: documentos encontrados e endereço divergente", () => {
    const r = suggestedCheck(rafael);
    expect(row(r, "ficha")).toMatchObject({
      state: "ok",
      detail: "01-perfil.pdf",
    });
    expect(row(r, "origem")?.state).toBe("ok");
    expect(row(r, "endereco")).toMatchObject({
      state: "atencao",
      answer: "Diverge",
    });
    expect(row(r, "endereco")?.detail).toContain("Rua do Farol");
    expect(row(r, "aporte")).toMatchObject({
      state: "ok",
      answer: "Abaixo do limite",
    });
    expect(row(r, "pep")).toMatchObject({
      state: "ok",
      answer: "Declarou que não é",
    });
  });

  it("Beatriz: aporte acima de US$ 50 mil com parcela sem comprovação; endereço confere pelo CEP", () => {
    const r = suggestedCheck(beatriz);
    expect(row(r, "aporte")).toMatchObject({
      state: "atencao",
      answer: "Acima, com parcela sem comprovação",
    });
    expect(row(r, "aporte")?.detail).toContain("consultoria de 2025");
    expect(row(r, "endereco")).toMatchObject({
      state: "ok",
      answer: "Confere",
    });
  });

  it("documento ausente vira atenção; sem os dois endereços, sem dado", () => {
    const r = suggestedCheck([rafael[0]]);
    expect(row(r, "comprovante")).toMatchObject({
      state: "atencao",
      answer: "Não encontrado",
    });
    expect(row(r, "origem")).toMatchObject({
      state: "atencao",
      answer: "Não encontrada",
    });
    expect(row(r, "endereco")?.state).toBe("sem_dado");
    expect(row(r, "aporte")?.state).toBe("sem_dado");
  });

  it("arquivo suspeito ou não lido fica fora do quadro e é listado à parte", () => {
    const r = suggestedCheck([
      {
        filename: "x.png",
        extraction: read("comprovante_endereco", { endereco: "A" }, [
          "instrucao_suspeita",
        ]),
      },
      { filename: "y.pdf", extraction: { status: "pendente", data: null } },
      { filename: "z.pdf", extraction: { status: "ilegivel", data: null } },
    ]);
    expect(r.suspicious).toEqual(["x.png"]);
    expect(r.unread).toEqual(["y.pdf", "z.pdf"]);
    // Com arquivo não lido, o que não apareceu não é dado como ausente
    expect(row(r, "comprovante")).toMatchObject({
      state: "sem_dado",
      answer: "Não encontrado entre os lidos",
    });
  });

  it("nunca usa palavra de decisão", () => {
    const text = JSON.stringify([
      suggestedCheck(rafael),
      suggestedCheck(beatriz),
    ]);
    expect(text).not.toMatch(/aprovad|validad|enquadrad|regular\b/i);
  });

  it("sameAddress compara pelo CEP quando há, senão pelo texto normalizado", () => {
    expect(sameAddress("Rua A, 1 - 00000-101", "R. A 1, CEP 00000101")).toBe(
      true,
    );
    expect(sameAddress("Rua Ácida, 1", "rua acida 1")).toBe(true);
    expect(sameAddress("Rua A, 1", "Rua B, 1")).toBe(false);
  });
});
