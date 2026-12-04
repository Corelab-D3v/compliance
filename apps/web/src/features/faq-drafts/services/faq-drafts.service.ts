import "server-only";
import {
  getDocument,
  listDocuments,
} from "@/features/documents/services/documents.service";
import { apiGetCached } from "@/lib/api-client";
import { docKind, parseDoc } from "@/lib/documents";
import { type FaqInfo, faqDraftListSchema } from "../types";

export async function listFaqDrafts() {
  const { data } = await apiGetCached("/faq-draft", faqDraftListSchema, {
    life: "live",
    tags: ["faq-drafts"],
  });
  return data;
}

/** O FAQ ativo mais novo (o mesmo que a API usa para montar a versão nova). */
export async function getFaqInfo(): Promise<FaqInfo> {
  const faq = (await listDocuments({ active: true }))
    .filter((d) => docKind(d.title).clay === "faq")
    .sort((a, b) => b.validFrom.localeCompare(a.validFrom))[0];
  if (!faq) return null;
  const items = parseDoc((await getDocument(faq.id)).text).items;
  return { version: faq.version, lastItem: items.at(-1)?.item ?? "" };
}
