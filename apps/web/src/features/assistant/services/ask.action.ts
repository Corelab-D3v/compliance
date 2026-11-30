"use server";

import { headers } from "next/headers";
import { ApiError } from "@/lib/api-client";
import { type AskResult, askInputSchema } from "../types";
import { askQuestion } from "./assistant.service";

export async function askLina(input: {
  question: string;
  referenceDate?: string;
  conversationId?: string;
}): Promise<AskResult> {
  const parsed = askInputSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0].message };
  }

  try {
    // Último IP do X-Forwarded-For: o que o proxy do Coolify acrescentou (o primeiro o visitante pode forjar)
    const clientIp = (await headers())
      .get("x-forwarded-for")
      ?.split(",")
      .at(-1)
      ?.trim();
    const data = await askQuestion(parsed.data, clientIp || undefined);
    return { ok: true, data };
  } catch (error) {
    if (error instanceof ApiError && error.status === 429) {
      return {
        ok: false,
        message:
          "Muitas perguntas em sequência. Espere um minuto e tente de novo.",
      };
    }
    return {
      ok: false,
      message:
        error instanceof ApiError
          ? error.message
          : "Não consegui falar com o assistente agora. Tente de novo em instantes.",
    };
  }
}
