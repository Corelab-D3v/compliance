import type { Metadata } from "next";
import { Suspense } from "react";
import { HomePage } from "@/features/dashboard/components/home-page";
import { HomeSkeleton } from "@/features/dashboard/components/home-skeleton";

export const metadata: Metadata = { title: "Hoje" };

export default function Page() {
  return (
    <Suspense fallback={<HomeSkeleton />}>
      <HomePage />
    </Suspense>
  );
}
