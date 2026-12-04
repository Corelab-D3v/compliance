import type { FaqDraftRow } from "@/infra/db/schema/index.js";

export type NewFaqDraft = {
	handoffId?: string;
	question: string;
	answer: string;
	by: string;
};

export type FaqDraftPatch = {
	question?: string;
	answer?: string;
	status?: "descartado";
};

export interface IFaqDraftsRepository {
	/** Mais novos primeiro. */
	findAll(limit: number): Promise<FaqDraftRow[]>;
	findById(id: string): Promise<FaqDraftRow | null>;
	findByIds(ids: string[]): Promise<FaqDraftRow[]>;
	/** NotFoundError se o encaminhamento de origem não existe. */
	create(draft: NewFaqDraft): Promise<FaqDraftRow>;
	/** Só mexe em rascunho; null se ele não está mais em rascunho (ou não existe). */
	update(
		id: string,
		patch: FaqDraftPatch,
		by: string,
	): Promise<FaqDraftRow | null>;
	/** Numa transação: marca cada um como aprovado com o item e a versão do FAQ em que entrou. */
	markApproved(
		items: { id: string; item: string }[],
		documentId: string,
		by: string,
	): Promise<FaqDraftRow[]>;
}
