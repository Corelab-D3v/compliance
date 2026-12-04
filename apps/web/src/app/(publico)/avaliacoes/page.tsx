import type { Metadata } from "next";
import { Suspense } from "react";
import { HubSkeleton } from "@/components/ui/page-skeleton";
import { AvaliacoesPage } from "@/features/transparency/components/avaliacoes-page";

export const metadata: Metadata = { title: "Avaliações" };

export default function Page({ searchParams }: PageProps<"/avaliacoes">) {
  return (
    <Suspense fallback={<HubSkeleton />}>
      <AvaliacoesPage searchParams={searchParams} />
    </Suspense>
  );
}
