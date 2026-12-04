import type {
	AttachmentExtraction,
	AttachmentRow,
	NewAttachmentRow,
} from "@/infra/db/schema/index.js";

export type ConversationFilesState = {
	ended: boolean;
	files: number;
	/** Algum encaminhamento da conversa ainda não resolvido. */
	openHandoff: boolean;
};

export interface IAttachmentsRepository {
	create(row: NewAttachmentRow): Promise<AttachmentRow>;
	/** Anexos do encaminhamento e, se houver, os que o visitante enviou na conversa dele; mais antigos primeiro. */
	findByHandoff(
		handoffId: string,
		conversationId: string | null,
	): Promise<AttachmentRow[]>;
	findById(id: string): Promise<AttachmentRow | null>;
	conversationState(conversationId: string): Promise<ConversationFilesState>;
	/** Nomes dos arquivos do visitante na conversa, mais antigos primeiro. */
	filenamesByConversation(conversationId: string): Promise<string[]>;
	/** Idempotente. */
	markEnded(conversationId: string): Promise<void>;
	/**
	 * Arquivos de conversa que podem sair: conversa encerrada ou sem atividade há `inactiveHours` horas,
	 * e sem encaminhamento aberto. Anexos de encaminhamento nunca entram.
	 */
	findDeletable(filter: {
		conversationId?: string;
		inactiveHours: number;
		limit: number;
	}): Promise<AttachmentRow[]>;
	deleteById(id: string): Promise<void>;
	/** Grava a leitura do arquivo; linha já apagada (faxina) → nada acontece. */
	setExtraction(id: string, extraction: AttachmentExtraction): Promise<void>;
}
