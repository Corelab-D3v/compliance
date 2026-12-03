import type { Metadata } from "next";
import { Suspense } from "react";
import { HubSkeleton } from "@/components/ui/page-skeleton";
import { BuscaPage } from "@/features/insights/components/busca-page";

export const metadata: Metadata = { title: "Como a Lina busca" };

export default function Page({ searchParams }: PageProps<"/busca">) {
  return (
    <Suspense fallback={<HubSkeleton />}>
      <BuscaPage searchParams={searchParams} />
    </Suspense>
  );
}
