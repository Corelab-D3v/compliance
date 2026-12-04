import type { ReactNode } from "react";
import { sessionUser } from "@/lib/session";
import { TeamLocked } from "./team-locked";

export async function TeamGate({ children }: { children: ReactNode }) {
  const user = await sessionUser();
  if (user?.admin) return children;
  return <TeamLocked email={user ? (user.email ?? null) : undefined} />;
}
