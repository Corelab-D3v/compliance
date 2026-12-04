import { createHash } from "node:crypto";
import { extractText } from "unpdf";
import {
	AppError,
	NotFoundError,
	UnprocessableError,
} from "@/core/errors/index.js";
import type { IReindexNotifier } from "@/infra/assistant/reindex-notifier.js";
import type { CacheService } from "@/infra/cache/cache.service.js";
import { intToIso, OPEN_ENDED, parseDocument } from "@/infra/corpus/parse.js";
import type { IFileChecker } from "@/infra/security/file-checks.js";
import type { IStorage } from "@/infra/storage/r2.js";
import type { IDocumentsRepository } from "@/modules/documents/interfaces/documents.repository.interface.js";
import type {
	IDocumentsService,
	UploadInput,
} from "@/modules/documents/interfaces/documents.service.interface.js";
import type { ListDocumentsQuery } from "@/modules/documents/schemas/index.js";

const MAX_BYTES = { markdown: 200 * 1024, pdf: 10 * 1024 * 1024 };
export const LIST_CACHE = "cache:documents";
const CACHE_TTL_SECONDS = 30;

// Data que existe no calendário: 2026-02-31 não volta igual depois do Date
const isRealDate = (iso: string) => {
	const d = new Date(iso);
	return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === iso;
};
const toBr = (iso: string) => iso.split("-").reverse().join("/");

export async function extractPdfText(buffer: Buffer) {
	const { text } = await extractText(new Uint8Array(buffer), {
		mergePages: true,
	});
	return text;
}

export class DocumentsService implements IDocumentsService {
	private repo: IDocumentsRepository;
	private storage: IStorage | null;
	private notifier: IReindexNotifier;
	private pdfText: (buffer: Buffer) => Promise<string>;
	private fileChecker: IFileChecker;
	private cache: CacheService;

	constructor({
		documentsRepository,
		storage,
		reindexNotifier,
		pdfText,
		fileChecker,
		cache,
	}: {
		documentsRepository: IDocumentsRepository;
		storage: IStorage | null;
		reindexNotifier: IReindexNotifier;
		pdfText: (buffer: Buffer) => Promise<string>;
		fileChecker: IFileChecker;
		cache: CacheService;
	}) {
		this.repo = documentsRepository;
		this.storage = storage;
		this.notifier = reindexNotifier;
		this.pdfText = pdfText;
		this.fileChecker = fileChecker;
		this.cache = cache;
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

	private async readText(format: "md" | "pdf", buffer: Buffer) {
		if (format === "md") {
			if (buffer.includes(0))
				throw new UnprocessableError(
					"Markdown com byte nulo: não parece texto.",
				);
			try {
				return new TextDecoder("utf-8", { fatal: true }).decode(buffer);
			} catch {
				throw new UnprocessableError("Markdown precisa estar em UTF-8.");
			}
		}
		let text: string;
		try {
			text = await this.pdfText(buffer);
		} catch {
			throw new UnprocessableError("Não foi possível ler o PDF.");
		}
		if (!text.trim())
			throw new UnprocessableError(
				"PDF sem texto (escaneado?): envie com texto selecionável.",
			);
		return text;
	}

	async upload({ filename, buffer: input, ip, by }: UploadInput) {
		// Extensão, tamanho, tipo real e conteúdo malicioso: tudo no checker
		const { ext, mime, buffer } = await this.fileChecker.check({
			filename,
			buffer: input,
			allowed: ["markdown", "pdf"],
			maxBytes: MAX_BYTES,
		});
		if (ext !== "md" && ext !== "pdf")
			throw new UnprocessableError("Envie um arquivo .md ou .pdf.");
		const storage = this.requireStorage();
		if (filename.length > 255)
			throw new UnprocessableError(
				"Nome do arquivo longo demais (máximo 255 caracteres).",
			);

		const text = await this.readText(ext, buffer);
		let chunks: ReturnType<typeof parseDocument>;
		try {
			chunks = parseDocument(filename, text);
		} catch (error) {
			throw new UnprocessableError(
				`Documento fora do formato: ${(error as Error).message}`,
			);
		}
		const [{ title, version, validFrom, validTo }] = chunks;
		// O parser aceita, mas o banco recusaria (virava 500)
		if (title.length > 255)
			throw new UnprocessableError(
				"Título longo demais (máximo 255 caracteres).",
			);
		if (version.length > 20)
			throw new UnprocessableError(
				"Versão longa demais (máximo 20 caracteres).",
			);
		const from = intToIso(validFrom);
		const to = validTo === OPEN_ENDED ? null : intToIso(validTo);
		for (const iso of [from, to])
			if (iso && !isRealDate(iso))
				throw new UnprocessableError(
					`Data de vigência inválida: ${toBr(iso)}.`,
				);
		if (to && to < from)
			throw new UnprocessableError(
				`Vigência termina antes de começar (${toBr(from)} a ${toBr(to)}).`,
			);

		const sha256 = createHash("sha256").update(buffer).digest("hex");
		const existing = await this.repo.findActiveBySha(sha256);
		if (existing) return { document: existing, created: false };

		const r2Key = `documents/${sha256}.${ext}`;
		const document = await this.repo.createVersion(
			{
				filename,
				title,
				version,
				validFrom: from,
				validTo: to,
				format: ext,
				text,
				sha256,
				sizeBytes: buffer.length,
				r2Key,
				uploadedIp: ip,
				uploadedBy: by ?? null,
			},
			() => storage.put(r2Key, buffer, mime),
		);
		await this.cache.del(LIST_CACHE);
		void this.notifier.reindex();
		return { document, created: true };
	}

	async list(query: ListDocumentsQuery) {
		const page = query.page ?? 1;
		const limit = query.limit ?? 20;
		// Biblioteca do site: lida a cada visita, muda só quando a equipe publica ou desativa
		return this.cache.remember(
			LIST_CACHE,
			`${query.active}:${page}:${limit}:${query.q ?? ""}`,
			CACHE_TTL_SECONDS,
			async () => {
				const { rows, total } = await this.repo.findAll({
					page,
					limit,
					active: query.active,
					q: query.q,
				});
				return {
					data: rows,
					meta: { total, page, limit, totalPages: Math.ceil(total / limit) },
				};
			},
		);
	}

	async getById(id: string) {
		const row = await this.repo.findById(id);
		if (!row) throw new NotFoundError("Document", id);
		return row;
	}

	async corpus() {
		const rows = await this.repo.findActive();
		return rows.map(
			({ filename, title, version, validFrom, validTo, text }) => ({
				filename,
				title,
				version,
				validFrom,
				validTo,
				text,
			}),
		);
	}

	async downloadUrl(id: string) {
		const storage = this.requireStorage();
		const row = await this.getById(id);
		return storage.signedUrl(row.r2Key, row.filename);
	}

	async setActive(id: string, active: boolean, by: string) {
		const row = await this.repo.setActive(id, active, by);
		if (!row) throw new NotFoundError("Document", id);
		await this.cache.del(LIST_CACHE);
		void this.notifier.reindex();
		return row;
	}
}
