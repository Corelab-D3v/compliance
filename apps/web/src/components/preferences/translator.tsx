"use client";

import { useEffect } from "react";
import { startTranslator } from "./translate";

export function Translator() {
  useEffect(() => {
    startTranslator();
  }, []);
  return null;
}
