"use client";

import { useEffect, useRef, useState } from "react";
import {
  forwardedCount,
  hasOpenHandoff,
  mergeTeamReplies,
  pollTeamReplies,
  type Visibility,
} from "../lib/team-reply";
import { teamRepliesSchema } from "../types";
import { useLinaChat } from "./use-lina-chat";

const documentVisibility: Visibility = {
  hidden: () => document.hidden,
  subscribe: (fn) => {
    document.addEventListener("visibilitychange", fn);
    window.addEventListener("focus", fn);
    return () => {
      document.removeEventListener("visibilitychange", fn);
      window.removeEventListener("focus", fn);
    };
  },
};

/**
 * Enquanto a conversa tiver encaminhamento aberto e a aba estiver visível, pergunta à equipe: a cada
 * 15 s nos primeiros 2 min, depois com intervalo crescente até 60 s, por até 30 min (a equipe leva
 * minutos para responder). Recomeça a cada novo encaminhamento e quando a aba volta (consulta na
 * hora). Devolve o texto para o aria-live.
 */
export function useTeamReplyPoll() {
  const { turns, conversationId, applyTeamReplies } = useLinaChat();
  const [announcement, setAnnouncement] = useState("");
  const latest = useRef(turns);
  const since = useRef<{ id?: string; at?: string }>({});
  const open = hasOpenHandoff(turns);
  const count = forwardedCount(turns);

  useEffect(() => {
    latest.current = turns;
  }, [turns]);

  // count nas dependências: um encaminhamento novo reabre a janela de 30 min
  useEffect(() => {
    if (!conversationId || !open || !count) return;
    if (since.current.id !== conversationId)
      since.current = { id: conversationId };
    return pollTeamReplies({
      check: async () => {
        const qs = new URLSearchParams({ conversationId });
        if (since.current.at) qs.set("since", since.current.at);
        const res = await fetch(`/api/lina/team-reply?${qs}`);
        if (!res.ok) return null;
        return teamRepliesSchema.parse(await res.json());
      },
      onData: (r) => {
        since.current.at = r.checkedAt;
        const { answered } = mergeTeamReplies(latest.current, r.data);
        applyTeamReplies(r.data);
        if (answered.length)
          setAnnouncement(
            `A equipe de compliance respondeu: ${answered.map((a) => a.text).join(" ")}`,
          );
      },
      visibility: documentVisibility,
    });
  }, [conversationId, open, count, applyTeamReplies]);

  return announcement;
}
