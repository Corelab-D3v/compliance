import "server-only";
import { apiGetCached } from "@/lib/api-client";
import { metricsSchema } from "../types";

/** Últimas 8 semanas (padrão da API), por semana. */
export function getMetrics() {
  return apiGetCached("/interaction/metrics?bucket=week", metricsSchema, {
    life: "live",
    tags: ["interactions"],
  });
}
