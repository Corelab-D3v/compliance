"use server";

import { updateTag } from "next/cache";
import { ApiError, apiFetch, teamActionError } from "@/lib/api-client";
import {
  type AssistantSettings,
  assistantSettingsSchema,
  type SettingsResponse,
  settingsResponseSchema,
} from "../types";

export type SaveResult =
  | { ok: true; data: SettingsResponse }
  | { ok: false; message: string; login?: true };

const MESSAGES: Record<number, string> = {
  503: "O login ou o assistente está fora do ar agora. Tente em instantes.",
};

export async function saveAssistantSettings(
  input: AssistantSettings,
): Promise<SaveResult> {
  const parsed = assistantSettingsSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: "Configuração inválida." };
  try {
    const data = await apiFetch("/settings/assistant", settingsResponseSchema, {
      method: "PATCH",
      body: JSON.stringify(parsed.data),
    });
    updateTag("settings");
    return { ok: true, data };
  } catch (e) {
    if (e instanceof ApiError)
      return {
        ok: false,
        ...(teamActionError(e.status, "salvar") ?? {
          message:
            MESSAGES[e.status] ??
            (e.status === 400 ? e.message : "Não consegui salvar agora."),
        }),
      };
    return { ok: false, message: "Não consegui salvar agora." };
  }
}
