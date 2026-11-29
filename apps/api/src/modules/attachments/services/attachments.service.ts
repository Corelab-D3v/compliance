import { createHash, randomUUID } from "node:crypto";
import type { FastifyBaseLogger } from "fastify";
import {
	AppError,
	NotFoundError,
	UnprocessableError,
} from "@/core/errors/index.js";
import type { IFileChecker } from "@/infra/security/file-checks.js";
import type { IStorage } from "@/infra/storage/r2.js";
import type { IAttachmentsRepository } from "@/modules/attachments/interfaces/attachments.repository.interface.js";
import type {
	IAttachmentsService,
	UploadAttachmentInput,
} from "@/modules/attachments/interfaces/attachments.service.interface.js";
import type { IHandoffsRepository } from "@/modules/handoffs/interfaces/handoffs.repository.interface.js";

const MAX_BYTES = { image: 5 * 1024 * 1024, pdf: 10 * 1024 * 1024 };

export class AttachmentsService implements IAttachmentsService {
	private repo: IAttachmentsRepository;
	private handoffs: IHandoffsRepository;
	private storage: IStorage | null;
	private fileChecker: IFileChecker;
	private logger: FastifyBaseLogger;

	constructor({
		attachmentsRepository,
		handoffsRepository,
		storage,
		fileChecker,
		logger,
	}: {
		attachmentsRepository: IAttachmentsRepository;
		handoffsRepository: IHandoffsRepository;
		storage: IStorage | null;
		fileChecker: IFileChecker;
		logger: FastifyBaseLogger;
	}) {
		this.repo = attachmentsRepository;
		this.handoffs = handoffsRepository;
		this.storage = storage;
		this.fileChecker = fileChecker;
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
		if (!(await this.handoffs.findById(id)))
			throw new NotFoundError("Handoff", id);
	}

	async upload({
		handoffId,
		filename,
		buffer: input,
		ip,
	}: UploadAttachmentInput) {
		// Antes de olhar o arquivo: encaminhamento inexistente não grava nada
		await this.requireHandoff(handoffId);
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
		const r2Key = `attachments/${handoffId}/${randomUUID()}.${ext}`;
		await storage.put(r2Key, buffer, mime);
		try {
			return await this.repo.create({
				handoffId,
				filename,
				mime,
				sizeBytes: buffer.length,
				sha256: createHash("sha256").update(buffer).digest("hex"),
				r2Key,
				uploadedIp: ip,
			});
		} catch (error) {
			this.logger.error(
				{ r2Key, err: error },
				"Anexo gravado no R2 sem linha no banco (chave órfã)",
			);
			throw error;
		}
	}

	async list(handoffId: string) {
		await this.requireHandoff(handoffId);
		return this.repo.findByHandoff(handoffId);
	}

	async downloadUrl(id: string) {
		const storage = this.requireStorage();
		const row = await this.repo.findById(id);
		if (!row) throw new NotFoundError("Attachment", id);
		return storage.signedUrl(row.r2Key, row.filename);
	}
}
