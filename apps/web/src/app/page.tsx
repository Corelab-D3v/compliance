import { Suspense } from "react";
import { HomePage } from "@/features/dashboard/components/home-page";
import { HomeSkeleton } from "@/features/dashboard/components/home-skeleton";

export default function Page() {
  return (
    <Suspense fallback={<HomeSkeleton />}>
      <HomePage />
    </Suspense>
  );
}
