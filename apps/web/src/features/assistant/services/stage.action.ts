"use server";

import { z } from "zod";
import { handoffListSchema } from "@/features/handoffs/types";
import { apiFetch } from "@/lib/api-client";
import { protocolOf } from "@/lib/documents";
import { interactionSchema, type Turn } from "../types";

/** Protocolo do encaminhamento que a pergunta acabou de abrir (a API cria ao registrar a resposta). */
export async function findProtocol(
  conversationId: string,
  question: string,
): Promise<{ id: string; protocol: string } | null> {
  if (!z.uuid().safeParse(conversationId).success) return null;
  try {
    const { data } = await apiFetch(
      "/handoff?limit=30&status=pending",
      handoffListSchema,
    );
    const h = data.find(
      (x) =>
        x.interaction.conversationId === conversationId &&
        x.interaction.question === question,
    );
    return h ? { id: h.id, protocol: protocolOf(h.id) } : null;
  } catch {
    return null;
  }
}

const listSchema = z.object({ data: z.array(interactionSchema) });

export type DemoScene = { kind: "found" | "handoff" | "guard"; turn: Turn };

export async function loadDemoScenes(): Promise<DemoScene[]> {
  try {
    const { data } = await apiFetch("/interaction?limit=100", listSchema);
    const clean = data.filter(
      (i) => !/\(\d{6,}\)\s*$/.test(i.question) && i.question.length <= 90,
    );
    const pick = (action: string, wantSources: boolean) =>
      clean.find(
        (i) => i.action === action && (!wantSources || i.sources.length > 0),
      ) ?? clean.find((i) => i.action === action);
    const scenes: [DemoScene["kind"], string][] = [
      ["found", "responder"],
      ["handoff", "abster_e_encaminhar"],
      ["guard", "manter_fontes"],
    ];
    return scenes.flatMap(([kind, action]) => {
      const i = pick(action, true);
      if (!i) return [];
      return [
        {
          kind,
          turn: {
            id: i.id,
            question: i.question,
            referenceDate: i.referenceDate,
            status: "done" as const,
            answer: {
              action: i.action,
              answer: i.answer,
              sources: i.sources,
              conversationId: i.conversationId ?? i.id,
              rewrittenQuestion: i.rewrittenQuestion,
            },
          },
        },
      ];
    });
  } catch {
    return [];
  }
}
