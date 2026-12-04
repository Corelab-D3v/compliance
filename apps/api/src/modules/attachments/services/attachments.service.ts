import { createHash, randomUUID } from "node:crypto";
import type { FastifyBaseLogger } from "fastify";
import { env } from "@/core/config/env.js";
import {
	AppError,
	NotFoundError,
	UnprocessableError,
} from "@/core/errors/index.js";
import type { IAttachmentReader } from "@/infra/assistant/attachment-reader.js";
import type { AttachmentExtraction } from "@/infra/db/schema/index.js";
import type { IFileChecker } from "@/infra/security/file-checks.js";
import type { IStorage } from "@/infra/storage/r2.js";
import type { IAttachmentsRepository } from "@/modules/attachments/interfaces/attachments.repository.interface.js";
import type {
	EndConversationResult,
	IAttachmentsService,
	UploadAttachmentInput,
} from "@/modules/attachments/interfaces/attachments.service.interface.js";
import type { IHandoffsRepository } from "@/modules/handoffs/interfaces/handoffs.repository.interface.js";

const MAX_BYTES = { image: 5 * 1024 * 1024, pdf: 10 * 1024 * 1024 };
// Arquivos que o visitante pode enviar numa conversa
export const MAX_CONVERSATION_FILES = 5;
// Por rodada da faxina; o resto fica para a próxima
const PURGE_BATCH = 200;

export class AttachmentsService implements IAttachmentsService {
	private repo: IAttachmentsRepository;
	private handoffs: IHandoffsRepository;
	private storage: IStorage | null;
	private fileChecker: IFileChecker;
	private reader: IAttachmentReader;
	private logger: FastifyBaseLogger;

	constructor({
		attachmentsRepository,
		handoffsRepository,
		storage,
		fileChecker,
		attachmentReader,
		logger,
	}: {
		attachmentsRepository: IAttachmentsRepository;
		handoffsRepository: IHandoffsRepository;
		storage: IStorage | null;
		fileChecker: IFileChecker;
		attachmentReader: IAttachmentReader;
		logger: FastifyBaseLogger;
	}) {
		this.repo = attachmentsRepository;
		this.handoffs = handoffsRepository;
		this.storage = storage;
		this.fileChecker = fileChecker;
		this.reader = attachmentReader;
		this.logger = logger;
	}

	private requireStorage() {
		if (!this.storage)
			throw new AppError(
				"Armazenamento (R2) não configurado",
				503,
				"STORAGE_UNAVAILABLE",
			);
		return this.storage;
	}

	private async requireHandoff(id: string) {
		const handoff = await this.handoffs.findById(id);
		if (!handoff) throw new NotFoundError("Handoff", id);
		return handoff;
	}

	async upload({
		handoffId,
		...file
	}: UploadAttachmentInput & { handoffId: string }) {
		// Antes de olhar o arquivo: encaminhamento inexistente não grava nada
		await this.requireHandoff(handoffId);
		return this.store(file, { handoffId }, `attachments/${handoffId}`);
	}

	async uploadToConversation({
		conversationId,
		...file
	}: UploadAttachmentInput & { conversationId: string }) {
		// Conversa sem trocas vale: o site cria o id ao abrir o chat e só ele chama (x-internal-key)
		const state = await this.repo.conversationState(conversationId);
		if (state.ended)
			throw new AppError(
				"Conversa encerrada: os arquivos dela já foram excluídos e ela não recebe novos.",
				409,
				"CONVERSATION_ENDED",
			);
		// shortcut: contagem sem trava, dois envios simultâneos podem passar de 5; o rate limit (5/min) segura
		if (state.files >= MAX_CONVERSATION_FILES)
			throw new AppError(
				`Limite de ${MAX_CONVERSATION_FILES} arquivos por conversa atingido.`,
				409,
				"ATTACHMENT_LIMIT",
			);
		const row = await this.store(
			file,
			{
				conversationId,
				// shortcut: "pendente" que cai num reinício fica assim (a tela mostra "não lido"); nova tentativa exigiria uma fila
				extraction: {
					status: this.reader.enabled ? "pendente" : "indisponivel",
					data: null,
				},
			},
			`conversations/${conversationId}`,
		);
		// Sem await: o envio não espera a leitura (segundos); o resultado vai para a própria linha
		if (this.reader.enabled) void this.readFile(row.id, row.mime);
		return row;
	}

	/** Lê o arquivo pelo assistente e grava o resultado. Nunca lança; linha já apagada → nada. */
	async readFile(id: string, mime: string) {
		try {
			await this.repo.setExtraction(id, await this.reader.read({ id, mime }));
		} catch (err) {
			// Só o nome do erro: o erro do Drizzle traz os parâmetros da query (o JSON lido)
			this.logger.error(
				{ attachmentId: id, err: (err as Error).name },
				"leitura do arquivo não gravada",
			);
		}
	}

	private async store(
		{ filename, buffer: input, ip, by }: UploadAttachmentInput,
		owner:
			| { handoffId: string }
			| { conversationId: string; extraction: AttachmentExtraction },
		prefix: string,
	) {
		if (filename.length > 255)
			throw new UnprocessableError(
				"Nome do arquivo longo demais (máximo 255 caracteres).",
			);
		const { ext, mime, buffer } = await this.fileChecker.check({
			filename,
			buffer: input,
			allowed: ["image", "pdf"],
			maxBytes: MAX_BYTES,
		});
		const storage = this.requireStorage();

		// R2 primeiro: se falhar, não fica linha apontando para arquivo inexistente
		const r2Key = `${prefix}/${randomUUID()}.${ext}`;
		await storage.put(r2Key, buffer, mime);
		try {
			return await this.repo.create({
				...owner,
				filename,
				mime,
				sizeBytes: buffer.length,
				sha256: createHash("sha256").update(buffer).digest("hex"),
				r2Key,
				uploadedIp: ip,
				uploadedBy: by ?? null,
			});
		} catch (error) {
			this.logger.error(
				{ r2Key, err: error },
				"Anexo gravado no R2 sem linha no banco (chave órfã)",
			);
			throw error;
		}
	}

	async list(handoffId: string, { visitorFiles }: { visitorFiles: boolean }) {
		const handoff = await this.requireHandoff(handoffId);
		// Com a chave interna (servidor do site), quem atende vê também o que o visitante enviou
		return this.repo.findByHandoff(
			handoffId,
			visitorFiles ? handoff.interaction.conversationId : null,
		);
	}

	async downloadUrl(id: string, { visitorFiles }: { visitorFiles: boolean }) {
		const storage = this.requireStorage();
		const row = await this.repo.findById(id);
		// Arquivo de visitante sem a chave: 404, como se não existisse (401 confirmaria o id)
		if (!row || (row.conversationId && !visitorFiles))
			throw new NotFoundError("Attachment", id);
		return storage.signedUrl(row.r2Key, row.filename);
	}

	async endConversation(
		conversationId: string,
	): Promise<EndConversationResult> {
		const state = await this.repo.conversationState(conversationId);
		await this.repo.markEnded(conversationId);
		// Encaminhamento aberto: a equipe precisa dos arquivos; saem quando ele for resolvido
		if (state.openHandoff) {
			const keptFiles = state.files
				? await this.repo.filenamesByConversation(conversationId)
				: [];
			return {
				deleted: 0,
				keptForHandoff: state.files,
				pending: 0,
				deletedFiles: [],
				keptFiles,
			};
		}
		const { deleted, pending, deletedFiles } = await this.purge({
			conversationId,
		});
		return { deleted, keptForHandoff: 0, pending, deletedFiles, keptFiles: [] };
	}

	async purgeConversation(conversationId: string) {
		try {
			await this.purge({ conversationId });
		} catch (err) {
			this.logger.error(err, "falha ao apagar arquivos da conversa");
		}
	}

	async purgeInactive() {
		try {
			const { deleted, pending } = await this.purge({});
			if (deleted || pending)
				this.logger.info(
					{ deleted, pending },
					"faxina de arquivos de conversa",
				);
		} catch (err) {
			this.logger.error(err, "falha na faxina de arquivos de conversa");
		}
	}

	/**
	 * R2 primeiro, banco depois: se o R2 falha a linha fica e a próxima faxina tenta de novo
	 * (apagar no R2 é idempotente). Sem R2 configurado não há o que apagar lá; a linha fica.
	 */
	private async purge({ conversationId }: { conversationId?: string }) {
		const rows = await this.repo.findDeletable({
			conversationId,
			inactiveHours: env.CONVERSATION_FILES_TTL_HOURS,
			limit: PURGE_BATCH,
		});
		const deletedFiles: string[] = [];
		if (!rows.length) return { deleted: 0, pending: 0, deletedFiles };
		const storage = this.requireStorage();
		let deleted = 0;
		for (const row of rows) {
			try {
				await storage.delete(row.r2Key);
				await this.repo.deleteById(row.id);
				deleted++;
				deletedFiles.push(row.filename);
			} catch (err) {
				this.logger.error(
					{ r2Key: row.r2Key, err },
					"arquivo de conversa não apagado; fica para a próxima faxina",
				);
			}
		}
		return { deleted, pending: rows.length - deleted, deletedFiles };
	}
}
