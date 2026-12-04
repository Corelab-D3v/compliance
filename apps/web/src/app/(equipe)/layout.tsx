import { Suspense } from "react";
import { AppShell } from "@/components/shell/app-shell";
import { ConsoleSkeleton } from "@/components/ui/page-skeleton";
import { TeamGate } from "@/features/auth/components/team-gate";

export default function Layout({ children }: LayoutProps<"/">) {
  return (
    <AppShell>
      <Suspense fallback={<ConsoleSkeleton />}>
        <TeamGate>{children}</TeamGate>
      </Suspense>
    </AppShell>
  );
}
