"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { forgetAllConversations } from "@/features/assistant/lib/local-history";
import { loadAuth, pushSession, renewSession } from "../lib/firebase";

/**
 * Mantém o cookie da sessão com o token do SDK: a cada troca (login, logout, renovação automática)
 * e ao voltar à aba ou focar a janela, quando o timer do SDK pode ter ficado parado. Se o cookie
 * estava com o token vencido, a página veio sem login: recarrega os dados do servidor.
 */
export function AuthSync() {
  const router = useRouter();
  useEffect(() => {
    let off: (() => void) | undefined;
    let last: string | null | undefined;
    loadAuth().then(async (auth) => {
      if (!auth) return;
      const { onIdTokenChanged } = await import("firebase/auth");
      off = onIdTokenChanged(auth, async (user) => {
        const uid = user?.uid ?? null;
        const stale = await pushSession(user ? await user.getIdToken() : null);
        // Saiu (logout, conta apagada): o histórico local não passa para o próximo visitante
        if (last && !uid) forgetAllConversations();
        if (stale || (last !== undefined && last !== uid)) router.refresh();
        last = uid;
      });
    });
    const wake = () => {
      if (!document.hidden) void renewSession();
    };
    document.addEventListener("visibilitychange", wake);
    window.addEventListener("focus", wake);
    return () => {
      off?.();
      document.removeEventListener("visibilitychange", wake);
      window.removeEventListener("focus", wake);
    };
  }, [router]);
  return null;
}
