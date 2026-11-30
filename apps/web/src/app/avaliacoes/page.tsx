import type { Metadata } from "next";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/ui/page-skeleton";
import { AvaliacoesPage } from "@/features/transparency/components/avaliacoes-page";

export const metadata: Metadata = { title: "Avaliações" };

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <AvaliacoesPage />
    </Suspense>
  );
}
