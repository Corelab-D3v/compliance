"use server";

import { ApiError } from "@/lib/api-client";
import type { ItemDetail, Trace } from "../types";
import { getItem, traceQuestion } from "./insights.service";

type Result<T> = { ok: true; data: T } | { ok: false; message: string };

const DAY = /^\d{4}-\d{2}-\d{2}$/;

function failure(e: unknown): { ok: false; message: string } {
  if (e instanceof ApiError) {
    if (e.status === 429)
      return {
        ok: false,
        message: "Muitas buscas seguidas. Espere um minuto e tente de novo.",
      };
    if (e.status === 401 || e.status === 503)
      return {
        ok: false,
        message: "A busca está indisponível agora. Tente de novo em instantes.",
      };
  }
  return { ok: false, message: "Não deu para buscar agora." };
}

export async function itemAction(
  id: string,
  date?: string,
): Promise<Result<ItemDetail>> {
  if (!/^[\w-]{1,80}$/.test(id))
    return { ok: false, message: "Item inválido." };
  try {
    return {
      ok: true,
      data: await getItem(id, date && DAY.test(date) ? date : undefined),
    };
  } catch (e) {
    return failure(e);
  }
}

export async function traceAction(
  question: string,
  date?: string,
): Promise<Result<Trace>> {
  const q = question.trim().slice(0, 500);
  if (q.length < 3) return { ok: false, message: "Escreva uma pergunta." };
  try {
    return {
      ok: true,
      data: await traceQuestion(q, date && DAY.test(date) ? date : undefined),
    };
  } catch (e) {
    return failure(e);
  }
}
