"use client";

import { ViewTransition } from "react";
import { cn } from "@/lib/cn";

export function NavPill({
  name,
  className,
}: {
  name: string;
  className?: string;
}) {
  return (
    <ViewTransition name={name} share="nav-pill" default="none">
      <span aria-hidden="true" className={cn("absolute -z-10", className)} />
    </ViewTransition>
  );
}
