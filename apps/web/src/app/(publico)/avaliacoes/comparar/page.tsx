import type { Metadata } from "next";
import { Suspense } from "react";
import { HubSkeleton } from "@/components/ui/page-skeleton";
import { AvaliacoesPage } from "@/features/transparency/components/avaliacoes-page";

export const metadata: Metadata = { title: "Avaliações" };

// /avaliacoes?rodada=… chega aqui pelo rewrite do next.config; a URL no navegador não muda.
export default function Page({
  searchParams,
}: PageProps<"/avaliacoes/comparar">) {
  return (
    <Suspense fallback={<HubSkeleton />}>
      <AvaliacoesPage searchParams={searchParams} />
    </Suspense>
  );
}
