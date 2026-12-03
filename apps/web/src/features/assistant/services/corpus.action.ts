"use server";

import { apiGetCached } from "@/lib/api-client";
import { type CorpusDoc, corpusSchema } from "../types";

/** Os documentos que a Lina consulta, com o texto, para desenhar a busca. */
export async function loadCorpus(): Promise<CorpusDoc[]> {
  try {
    const { data } = await apiGetCached("/document/corpus", corpusSchema, {
      life: "minutes",
      tags: ["documents"],
    });
    return data;
  } catch {
    return [];
  }
}
