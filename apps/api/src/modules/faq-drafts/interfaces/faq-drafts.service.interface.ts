import type { DocumentRow } from "@/infra/db/schema/index.js";
import type {
	CreateFaqDraftBody,
	FaqDraft,
	UpdateFaqDraftBody,
} from "@/modules/faq-drafts/schemas/index.js";

export interface IFaqDraftsService {
	list(): Promise<FaqDraft[]>;
	create(body: CreateFaqDraftBody, by: string): Promise<FaqDraft>;
	update(id: string, body: UpdateFaqDraftBody, by: string): Promise<FaqDraft>;
	/** Junta os rascunhos numa versão nova do FAQ (upload normal: supersede, R2, reindex). */
	publish(
		ids: string[],
		by: string,
		ip: string | null,
	): Promise<{ document: DocumentRow; drafts: FaqDraft[] }>;
}
