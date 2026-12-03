"use client";

import { ErrorState } from "@/components/ui/error-state";

export default function ErrorPage({
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  return <ErrorState retry={retry} home="/equipe" />;
}
