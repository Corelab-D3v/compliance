import "server-only";
import { apiFetch } from "@/lib/api-client";
import { incidentListSchema } from "../types";

export async function listIncidents() {
  const { data } = await apiFetch("/incident?limit=50", incidentListSchema);
  return data;
}
