import type { Metadata } from "next";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/ui/page-skeleton";
import { ConformidadePage } from "@/features/transparency/components/conformidade-page";

export const metadata: Metadata = { title: "Conformidade" };

export default function Page({ searchParams }: PageProps<"/conformidade">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <ConformidadePage searchParams={searchParams} />
    </Suspense>
  );
}
