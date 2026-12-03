import type { Metadata } from "next";
import { Suspense } from "react";
import { ConsoleSkeleton } from "@/components/ui/page-skeleton";
import { QueuePage } from "@/features/handoffs/components/queue-page";

export const metadata: Metadata = { title: "Painel de senhas" };

export default function Page({ searchParams }: PageProps<"/equipe/fila">) {
  return (
    <Suspense fallback={<ConsoleSkeleton />}>
      <QueuePage searchParams={searchParams} />
    </Suspense>
  );
}
