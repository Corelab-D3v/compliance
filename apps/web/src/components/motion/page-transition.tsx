"use client";

import { type ReactNode, ViewTransition } from "react";

const BY_TYPE = {
  "nav-tab": "page-swap",
  "nav-forward": "nav-forward",
  "nav-back": "nav-back",
  default: "none",
};

export function PageTransition({ children }: { children: ReactNode }) {
  return (
    <ViewTransition
      enter={BY_TYPE}
      exit={BY_TYPE}
      update={BY_TYPE}
      default="none"
    >
      <div className="page-view">{children}</div>
    </ViewTransition>
  );
}
