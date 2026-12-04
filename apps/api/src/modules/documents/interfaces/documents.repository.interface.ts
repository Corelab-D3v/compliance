import type { DocumentRow, NewDocumentRow } from "@/infra/db/schema/index.js";

export interface IDocumentsRepository {
	findActiveBySha(sha256: string): Promise<DocumentRow | null>;
	/**
	 * Numa transação: trava as versões ativas de mesmo título, aplica `supersede` (409 se conflitar),
	 * insere a nova e chama `write` (o R2) antes de confirmar. Se `write` falhar, nada fica gravado.
	 */
	createVersion(
		row: NewDocumentRow,
		write: () => Promise<void>,
	): Promise<DocumentRow>;
	findAll(q: {
		page: number;
		limit: number;
		active?: boolean;
		q?: string;
	}): Promise<{ rows: DocumentRow[]; total: number }>;
	findById(id: string): Promise<DocumentRow | null>;
	/** Todos os ativos, inclusive versões encerradas (perguntas sobre datas passadas). */
	findActive(): Promise<DocumentRow[]>;
	setActive(
		id: string,
		active: boolean,
		by: string,
	): Promise<DocumentRow | null>;
}
