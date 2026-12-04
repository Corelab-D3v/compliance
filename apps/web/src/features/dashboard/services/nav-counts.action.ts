"use server";

import { getStats } from "@/features/handoffs/services/handoffs.service";
import { countIncidents } from "@/features/security/services/incidents.service";
import { sessionUser } from "@/lib/session";

export type NavCounts = { pending: number; incidents: number };

export async function getNavCounts(): Promise<NavCounts> {
  if (!(await sessionUser())?.admin) return { pending: 0, incidents: 0 };
  const [stats, incidents] = await Promise.allSettled([
    getStats(),
    countIncidents("open"),
  ]);
  return {
    pending: stats.status === "fulfilled" ? stats.value.handoffs.pending : 0,
    incidents: incidents.status === "fulfilled" ? incidents.value : 0,
  };
}
