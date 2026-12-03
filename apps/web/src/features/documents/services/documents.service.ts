import "server-only";
import { apiGetCached } from "@/lib/api-client";
import { documentListSchema, documentWithTextSchema } from "../types";

export async function listDocuments(opts: { active?: boolean } = {}) {
  const query = new URLSearchParams({ limit: "100" });
  if (opts.active !== undefined) query.set("active", String(opts.active));
  const { data } = await apiGetCached(
    `/document?${query}`,
    documentListSchema,
    { life: "minutes", tags: ["documents"] },
  );
  return data;
}

export function getDocument(id: string) {
  return apiGetCached(`/document/${id}`, documentWithTextSchema, {
    life: "minutes",
    tags: ["documents"],
  });
}

/** Acha a versão citada (arquivo + versão) entre os documentos ativos. */
export async function findCitedDocument(filename: string, version: string) {
  const docs = await listDocuments({ active: true });
  const doc =
    docs.find((d) => d.filename === filename && d.version === version) ??
    docs.find((d) => d.filename === filename);
  return doc ? getDocument(doc.id) : null;
}
