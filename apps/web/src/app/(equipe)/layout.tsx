import { Suspense } from "react";
import { AppShell } from "@/components/shell/app-shell";
import { ReadOnlyBanner } from "@/features/auth/components/read-only-banner";

export default function Layout({ children }: LayoutProps<"/">) {
  return (
    <AppShell
      notice={
        <Suspense fallback={null}>
          <ReadOnlyBanner />
        </Suspense>
      }
    >
      {children}
    </AppShell>
  );
}
