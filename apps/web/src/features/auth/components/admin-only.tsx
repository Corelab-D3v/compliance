import type { ReactNode } from "react";
import { sessionUser } from "@/lib/session";

/**
 * Ação da equipe: o admin recebe `children`; quem não é admin (visitante ou conta comum) recebe
 * `fallback`, a mesma ação travada (LockedAction), para ver o que a equipe faz sem poder fazer.
 * Só a tela: quem barra de verdade é a API (403 sem a claim admin).
 */
export async function AdminOnly({
  children,
  fallback,
}: {
  children: ReactNode;
  fallback: ReactNode;
}) {
  const user = await sessionUser();
  return user?.admin ? children : fallback;
}
