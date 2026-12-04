import type { AttachmentRow } from "@/infra/db/schema/index.js";

export type UploadAttachmentInput = {
	filename: string;
	buffer: Buffer;
	ip: string | null;
	/** uid do admin que anexa ao encaminhamento; ausente no arquivo do visitante. */
	by?: string;
};

export type EndConversationResult = {
	/** Arquivos apagados do R2 e do banco agora. */
	deleted: number;
	/** Mantidos porque a conversa tem encaminhamento aberto; saem quando ele for resolvido. */
	keptForHandoff: number;
	/** Falharam no R2; a faxina tenta de novo. */
	pending: number;
	/** Nomes dos arquivos apagados agora (o aviso do chat lista quais). */
	deletedFiles: string[];
	/** Nomes dos arquivos mantidos para o encaminhamento aberto. */
	keptFiles: string[];
};

export interface IAttachmentsService {
	upload(
		input: UploadAttachmentInput & { handoffId: string },
	): Promise<AttachmentRow>;
	uploadToConversation(
		input: UploadAttachmentInput & { conversationId: string },
	): Promise<AttachmentRow>;
	/** `visitorFiles`: inclui os arquivos do visitante da conversa (só com a chave interna). */
	list(
		handoffId: string,
		opts: { visitorFiles: boolean },
	): Promise<AttachmentRow[]>;
	/** Arquivo de visitante sem `visitorFiles` é 404. */
	downloadUrl(id: string, opts: { visitorFiles: boolean }): Promise<string>;
	endConversation(conversationId: string): Promise<EndConversationResult>;
	/** Apaga o que já pode sair dessa conversa (encerrada ou inativa, sem encaminhamento aberto). Nunca lança. */
	purgeConversation(conversationId: string): Promise<void>;
	/** Faxina periódica de todas as conversas. Nunca lança. */
	purgeInactive(): Promise<void>;
}
