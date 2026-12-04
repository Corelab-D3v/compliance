"use server";

import { ApiError } from "@/lib/api-client";
import { type AskInput, type AskResult, askInputSchema } from "../types";
import { askQuestion } from "./assistant.service";

export async function askLina(input: AskInput): Promise<AskResult> {
  const parsed = askInputSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0].message };
  }

  try {
    const data = await askQuestion(parsed.data);
    return { ok: true, data };
  } catch (error) {
    if (error instanceof ApiError && error.status === 401)
      return { ok: false, message: error.message, login: true };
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
