import { AppShell } from "@/components/shell/app-shell";

export default function Layout({ children }: LayoutProps<"/">) {
  return <AppShell>{children}</AppShell>;
}
