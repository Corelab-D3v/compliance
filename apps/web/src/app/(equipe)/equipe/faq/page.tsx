import type { Metadata } from "next";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/ui/page-skeleton";
import { DraftsPage } from "@/features/faq-drafts/components/drafts-page";

export const metadata: Metadata = { title: "Rascunhos do FAQ" };

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <DraftsPage />
    </Suspense>
  );
}
