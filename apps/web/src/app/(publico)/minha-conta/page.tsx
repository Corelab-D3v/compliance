import type { Metadata } from "next";
import { Suspense } from "react";
import { PageSkeleton } from "@/components/ui/page-skeleton";
import { AccountPage } from "@/features/account/components/account-page";

export const metadata: Metadata = { title: "Minha conta" };

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <AccountPage />
    </Suspense>
  );
}
