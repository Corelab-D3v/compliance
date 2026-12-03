import type { Metadata } from "next";
import { Suspense } from "react";
import { HubSkeleton } from "@/components/ui/page-skeleton";
import { ConformidadePage } from "@/features/transparency/components/conformidade-page";

export const metadata: Metadata = { title: "Conformidade" };

export default function Page() {
  return (
    <Suspense fallback={<HubSkeleton />}>
      <ConformidadePage />
    </Suspense>
  );
}
