import "server-only";
import { apiFetch } from "@/lib/api-client";
import { evaluationListSchema, evaluationSchema, reportSchema } from "../types";

export function latestEvaluation() {
  return apiFetch("/evaluation/latest", evaluationSchema);
}

export async function evaluationHistory() {
  const { data } = await apiFetch("/evaluation?limit=20", evaluationListSchema);
  return data;
}

/** O relatório completo vem do R2 por URL assinada (a API responde 302; o fetch segue). */
export function evaluationReport(id: string) {
  return apiFetch(`/evaluation/${id}/report`, reportSchema);
}
