"use server";

import { sessionUser } from "@/lib/session";
import { searchQuerySchema } from "../types";
import { searchConsole } from "./search.service";

/** Pesquisa do console: texto vindo do navegador, validado antes de tocar a API. */
export async function searchConsoleAction(query: string) {
  if (!(await sessionUser())?.admin) return [];
  const q = searchQuerySchema.safeParse(query);
  if (!q.success) return [];
  return searchConsole(q.data);
}
