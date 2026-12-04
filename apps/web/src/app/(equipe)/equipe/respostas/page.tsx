import type { Metadata } from "next";
import { Suspense } from "react";
import { ConsoleSkeleton } from "@/components/ui/page-skeleton";
import { AuditPage } from "@/features/audit/components/audit-page";

export const metadata: Metadata = { title: "Respostas registradas" };

export default function Page({ searchParams }: PageProps<"/equipe/respostas">) {
  return (
    <Suspense fallback={<ConsoleSkeleton />}>
      <AuditPage searchParams={searchParams} />
    </Suspense>
  );
}
