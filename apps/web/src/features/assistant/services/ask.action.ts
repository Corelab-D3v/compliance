"use server";

import { headers } from "next/headers";
import { ApiError } from "@/lib/api-client";
import { type AskState, askInputSchema } from "../types";
import { askQuestion } from "./assistant.service";

export async function askAction(
  _prev: AskState,
  formData: FormData,
): Promise<AskState> {
  const parsed = askInputSchema.safeParse({
    question: formData.get("question"),
    referenceDate: formData.get("referenceDate"),
  });
  if (!parsed.success) {
    return { status: "error", message: parsed.error.issues[0].message };
  }

  try {
    // Último IP do X-Forwarded-For: o que o proxy do Coolify acrescentou (o primeiro o visitante pode forjar)
    const clientIp = (await headers())
      .get("x-forwarded-for")
      ?.split(",")
      .at(-1)
      ?.trim();
    const data = await askQuestion(parsed.data, clientIp || undefined);
    return { status: "success", input: parsed.data, data };
  } catch (error) {
    const message =
      error instanceof ApiError
        ? error.message
        : "Não foi possível falar com o assistente agora.";
    return { status: "error", message, input: parsed.data };
  }
}
