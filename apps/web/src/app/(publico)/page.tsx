import { Suspense } from "react";
import { LandingPage } from "@/features/home/components/landing-page";

export default function Page() {
  return (
    <Suspense fallback={<div className="min-h-[80dvh]" />}>
      <LandingPage />
    </Suspense>
  );
}
