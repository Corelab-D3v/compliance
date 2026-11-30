import { Suspense } from "react";
import { PageSkeleton } from "@/components/ui/page-skeleton";
import { DocumentDetail } from "@/features/documents/components/document-detail";

export default function Page({ params }: PageProps<"/documentos/[id]">) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <DocumentDetail params={params} />
    </Suspense>
  );
}
