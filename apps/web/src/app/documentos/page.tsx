import type { Metadata } from "next";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/ui/page-skeleton";
import { DocumentsPage } from "@/features/documents/components/documents-page";

export const metadata: Metadata = { title: "Documentos" };

export default function Page({ searchParams }: PageProps<"/documentos">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <DocumentsPage searchParams={searchParams} />
    </Suspense>
  );
}
