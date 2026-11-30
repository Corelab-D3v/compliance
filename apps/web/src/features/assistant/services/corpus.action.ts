"use server";

import { apiFetch } from "@/lib/api-client";
import { type CorpusDoc, corpusSchema } from "../types";

/** Os documentos que a Lina consulta, com o texto, para desenhar a busca. */
export async function loadCorpus(): Promise<CorpusDoc[]> {
  try {
    const { data } = await apiFetch("/document/corpus", corpusSchema);
    return data;
  } catch {
    return [];
  }
}
