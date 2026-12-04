import { describe, expect, it } from "vitest";
import type { ComparedRun } from "../types";
import {
  DEFAULT_MODEL_IDS,
  failureText,
  fusionText,
  parseIds,
  tradeoff,
} from "./compare";

const A = "1966be28-6ad3-461c-92e8-ae2f6391a315";
const B = "7d0d439a-8a7d-49c4-8cca-3e49ea6abc77";

const run = (
  id: string,
  ok: number,
  medianMs: number | null,
  extra: Partial<ComparedRun> = {},
): ComparedRun => ({
  id,
  createdAt: "2026-12-04T15:00:00.000Z",
  name: id,
  chatModel: `vendor/${id}`,
  retrievalMode: "vetor",
  ensembleMembers: null,
  fusion: null,
  graphCalibration: "sem grafo",
  totals: {
    pass: { ok, total: 48 },
    action: { ok, total: 48 },
    citation: { ok, total: 48 },
    retrieval: { ok: 40, total: 43 },
  },
  latency: {
    total: medianMs == null ? null : { medianMs, p90Ms: medianMs * 2 },
    generation: null,
  },
  reportAvailable: true,
  ...extra,
});

describe("parseIds", () => {
  it("aceita de 2 a 4 uuids e tira os repetidos", () => {
    expect(parseIds([A, B, A])).toEqual([A, B]);
  });
  it("volta ao padrão com um id só, lixo ou mais de 4", () => {
    expect(parseIds(A)).toEqual([...DEFAULT_MODEL_IDS]);
    expect(parseIds(["x", "../admin"])).toEqual([...DEFAULT_MODEL_IDS]);
    expect(parseIds(undefined)).toEqual([...DEFAULT_MODEL_IDS]);
    const five = [...DEFAULT_MODEL_IDS, A.replace("1966", "2966")];
    expect(parseIds([...five, B])).toEqual([...DEFAULT_MODEL_IDS]);
  });
});

describe("fusionText", () => {
  it("diz em português o limite de inserções do grafo", () => {
    const [first] = fusionText({
      rrfK: 60,
      vectorWeight: 1,
      graphWeight: 1,
      hubDamping: 0,
      maxInserts: 1,
    });
    expect(first).toBe(
      "O grafo pode acrescentar no máximo 1 item que a busca vetorial não achou.",
    );
  });
});

describe("failureText", () => {
  it("traduz os critérios que falharam", () => {
    expect(
      failureText({ reason: "answered", checks: ["citation", "facts"] }),
    ).toBe("citou a fonte errada, faltou o dado pedido");
    expect(failureText({ reason: "ai_error", checks: [] })).toBe(
      "o modelo falhou ao responder",
    );
  });
});

describe("tradeoff", () => {
  it("compara a que mais acerta com a melhor entre as mais rápidas", () => {
    const text = tradeoff([
      run("calibrado", 46, 2424),
      run("ensemble", 47, 9490, { ensembleMembers: ["a", "b", "c"] }),
      run("antigo", 45, null),
      run("vetor", 44, 2419),
    ]);
    expect(text).toBe(
      "O ensemble de 3 modelos acerta 1 pergunta a mais que calibrado (só busca vetorial), mas leva 3,9 vezes o tempo: 9,5 s contra 2,4 s na mediana.",
    );
  });
  it("sem tempo medido não arrisca frase", () => {
    expect(tradeoff([run("a", 45, null), run("b", 44, null)])).toBeNull();
  });
});
