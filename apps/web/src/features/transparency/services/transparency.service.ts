import "server-only";
import { apiGetCached } from "@/lib/api-client";
import {
  compareOptionsSchema,
  comparisonSchema,
  evaluationListSchema,
  evaluationSchema,
  reportSchema,
} from "../types";

export function latestEvaluation() {
  return apiGetCached("/evaluation/latest", evaluationSchema, {
    life: "minutes",
    tags: ["evaluations"],
  });
}

export async function evaluationHistory() {
  const { data } = await apiGetCached(
    "/evaluation?limit=20",
    evaluationListSchema,
    { life: "minutes", tags: ["evaluations"] },
  );
  return data;
}

/** O relatório vem do R2 por URL assinada (a API responde 302; o fetch segue). Imutável por id. */
export function evaluationReport(id: string) {
  return apiGetCached(`/evaluation/${id}/report`, reportSchema, {
    life: "max",
    tags: ["evaluations"],
  });
}

/** Rodadas lado a lado. Sempre com ids: sem eles a API escolhe por nome, e há rodada mal rotulada. Imutável por ids. */
export function evaluationCompare(ids: readonly string[]) {
  return apiGetCached(
    `/evaluation/compare?ids=${ids.join(",")}`,
    comparisonSchema,
    { life: "max", tags: ["evaluations"] },
  );
}

/** Opções do seletor Modelo A / Modelo B, já com rótulo pronto. */
export function evaluationCompareOptions() {
  return apiGetCached("/evaluation/compare/options", compareOptionsSchema, {
    life: "minutes",
    tags: ["evaluations"],
  });
}
