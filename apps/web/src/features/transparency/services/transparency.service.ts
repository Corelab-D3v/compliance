import "server-only";
import { apiGetCached } from "@/lib/api-client";
import { evaluationListSchema, evaluationSchema, reportSchema } from "../types";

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

/** O relatório completo vem do R2 por URL assinada (a API responde 302; o fetch segue). */
export function evaluationReport(id: string) {
  return apiGetCached(`/evaluation/${id}/report`, reportSchema, {
    life: "hours",
    tags: ["evaluations"],
  });
}
