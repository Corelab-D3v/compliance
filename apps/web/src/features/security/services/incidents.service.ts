import "server-only";
import { apiGetCached } from "@/lib/api-client";
import { incidentListSchema } from "../types";

export async function listIncidents() {
  const { data } = await apiGetCached(
    "/incident?limit=50",
    incidentListSchema,
    {
      life: "live",
      tags: ["incidents"],
    },
  );
  return data;
}
