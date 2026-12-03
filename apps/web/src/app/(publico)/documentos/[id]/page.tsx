import { Suspense } from "react";
import { DocumentSkeleton } from "@/components/ui/page-skeleton";
import { DocumentDetail } from "@/features/documents/components/document-detail";

export default function Page({ params }: PageProps<"/documentos/[id]">) {
  return (
    <Suspense fallback={<DocumentSkeleton />}>
      <DocumentDetail params={params} />
    </Suspense>
  );
}
