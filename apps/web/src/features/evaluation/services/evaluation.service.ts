import "server-only";
import { cacheLife } from "next/cache";
import { apiFetch } from "@/lib/api-client";
import { evaluationListSchema } from "../types";

// Rodadas novas só entram via `npm run eval`: alguns minutos de cache bastam.
export async function listEvaluations() {
  "use cache";
  cacheLife("minutes");
  return apiFetch("/evaluation?limit=20", evaluationListSchema);
}
