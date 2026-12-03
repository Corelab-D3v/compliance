import type { Metadata } from "next";
import { Suspense } from "react";
import { ConsoleSkeleton } from "@/components/ui/page-skeleton";
import { SecurityPage } from "@/features/security/components/security-page";

export const metadata: Metadata = { title: "Ocorrências" };

export default function Page({ searchParams }: PageProps<"/equipe/seguranca">) {
  return (
    <Suspense fallback={<ConsoleSkeleton />}>
      <SecurityPage searchParams={searchParams} />
    </Suspense>
  );
}
