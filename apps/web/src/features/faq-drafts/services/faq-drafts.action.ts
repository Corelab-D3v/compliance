"use server";

import { updateTag } from "next/cache";
import { z } from "zod";
import { ApiError, apiFetch, teamActionError } from "@/lib/api-client";
import {
  type DraftText,
  draftTextSchema,
  faqDraftSchema,
  publishResultSchema,
} from "../types";

export type DraftResult =
  | { ok: true; message: string }
  | { ok: false; message: string; login?: true };

const fail = (error: unknown, action: string): DraftResult => {
  if (!(error instanceof ApiError))
    return { ok: false, message: "Não consegui falar com a API agora." };
  return {
    ok: false,
    ...(teamActionError(error.status, action) ?? { message: error.message }),
  };
};

const invalid = {
  ok: false,
  message: "A pergunta e a resposta precisam ter pelo menos 3 letras.",
} as const;

/** Fila → rascunho. Nada entra na base oficial aqui. */
export async function proposeFaqDraft(
  handoffId: string,
  input: DraftText,
): Promise<DraftResult> {
  const parsed = draftTextSchema.safeParse(input);
  if (!parsed.success || !z.uuid().safeParse(handoffId).success) return invalid;
  try {
    await apiFetch("/faq-draft", faqDraftSchema, {
      method: "POST",
      body: JSON.stringify({ handoffId, ...parsed.data }),
    });
    updateTag("faq-drafts");
    return { ok: true, message: "Rascunho criado para revisão." };
  } catch (error) {
    return fail(error, "propor ao FAQ");
  }
}

export async function saveFaqDraft(
  id: string,
  input: DraftText,
): Promise<DraftResult> {
  const parsed = draftTextSchema.safeParse(input);
  if (!parsed.success || !z.uuid().safeParse(id).success) return invalid;
  try {
    await apiFetch(`/faq-draft/${id}`, faqDraftSchema, {
      method: "PATCH",
      body: JSON.stringify(parsed.data),
    });
    updateTag("faq-drafts");
    return { ok: true, message: "Rascunho salvo." };
  } catch (error) {
    return fail(error, "salvar o rascunho");
  }
}

export async function discardFaqDraft(id: string): Promise<DraftResult> {
  if (!z.uuid().safeParse(id).success)
    return { ok: false, message: "Rascunho inválido." };
  try {
    await apiFetch(`/faq-draft/${id}`, faqDraftSchema, {
      method: "PATCH",
      body: JSON.stringify({ status: "descartado" }),
    });
    updateTag("faq-drafts");
    return { ok: true, message: "Rascunho descartado." };
  } catch (error) {
    return fail(error, "descartar");
  }
}

/** Aprova e publica: a API sobe uma versão nova do FAQ e a Lina reindexa. */
export async function publishFaqDrafts(ids: string[]): Promise<DraftResult> {
  const parsed = z.array(z.uuid()).min(1).max(50).safeParse(ids);
  if (!parsed.success)
    return { ok: false, message: "Escolha pelo menos um rascunho." };
  try {
    const { document, drafts } = await apiFetch(
      "/faq-draft/publish",
      publishResultSchema,
      { method: "POST", body: JSON.stringify({ ids: parsed.data }) },
    );
    updateTag("faq-drafts");
    updateTag("documents");
    updateTag("graph");
    const items = drafts.map((d) => `§${d.item}`).join(", ");
    return {
      ok: true,
      message: `FAQ v${document.version} publicado com ${items}. A Lina já está reindexando.`,
    };
  } catch (error) {
    return fail(error, "aprovar e publicar");
  }
}
