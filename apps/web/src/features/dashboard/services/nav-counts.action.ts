"use server";

import { getStats } from "@/features/handoffs/services/handoffs.service";
import { listIncidents } from "@/features/security/services/incidents.service";

export type NavCounts = { pending: number; incidents: number };

export async function getNavCounts(): Promise<NavCounts> {
  const [stats, incidents] = await Promise.allSettled([
    getStats(),
    listIncidents(),
  ]);
  return {
    pending: stats.status === "fulfilled" ? stats.value.handoffs.pending : 0,
    incidents:
      incidents.status === "fulfilled"
        ? incidents.value.filter((i) => i.status === "open").length
        : 0,
  };
}
