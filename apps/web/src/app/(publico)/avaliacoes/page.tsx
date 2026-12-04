import type { Metadata } from "next";
import { Suspense } from "react";
import { HubSkeleton } from "@/components/ui/page-skeleton";
import { AvaliacoesPage } from "@/features/transparency/components/avaliacoes-page";

export const metadata: Metadata = { title: "Avaliações" };

// Sem searchParams: a página é estática. `?rodada=…` cai em ./comparar (rewrite no next.config).
export default function Page() {
  return (
    <Suspense fallback={<HubSkeleton />}>
      <AvaliacoesPage />
    </Suspense>
  );
}
