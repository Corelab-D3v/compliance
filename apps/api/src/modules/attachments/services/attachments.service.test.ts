import { createHash } from "node:crypto";
import type { FastifyBaseLogger } from "fastify";
import { Jimp } from "jimp";
import { beforeAll, describe, expect, it, vi } from "vitest";
import {
	type IAttachmentReader,
	noopAttachmentReader,
} from "@/infra/assistant/attachment-reader.js";
import {
	fileChecker,
	noopMalwareScanner,
} from "@/infra/security/file-checks.js";
import type { IStorage } from "@/infra/storage/r2.js";
import type { IAttachmentsRepository } from "@/modules/attachments/interfaces/attachments.repository.interface.js";
import type { IHandoffsRepository } from "@/modules/handoffs/interfaces/handoffs.repository.interface.js";
import { minimalPdf } from "@/testing/pdf-fixtures.js";
import { AttachmentsService } from "./attachments.service.js";

const HANDOFF = "0b6f3a52-6a3f-4f1e-9d0e-2f3a1c7b9e11";
const CONV = "2d8e5c74-8c5f-4a3e-9f2a-4a5c3e9d1a33";

let png: Buffer;
beforeAll(async () => {
	png = await new Jimp({ width: 4, height: 4, color: 0xff0000ff }).getBuffer(
		"image/png",
	);
});

const setup = ({
	handoff = { id: HANDOFF, interaction: { conversationId: CONV } } as unknown,
	conversation = { ended: false, files: 0, openHandoff: false },
	deletable = [] as { id: string; r2Key: string; filename?: string }[],
	filenames = [] as string[],
	storage = {
		put: vi.fn().mockResolvedValue(undefined),
		delete: vi.fn().mockResolvedValue(undefined),
		signedUrl: vi.fn().mockResolvedValue("https://signed"),
	} as Record<string, ReturnType<typeof vi.fn>> | null,
	create = vi.fn(async (row: Record<string, unknown>) => ({
		id: "a1",
		...row,
		createdAt: new Date(),
	})),
	reader = noopAttachmentReader as IAttachmentReader,
} = {}) => {
	const repo = {
		create,
		findByHandoff: vi.fn().mockResolvedValue([]),
		findById: vi.fn().mockResolvedValue(null),
		conversationState: vi.fn().mockResolvedValue(conversation),
		filenamesByConversation: vi.fn().mockResolvedValue(filenames),
		markEnded: vi.fn().mockResolvedValue(undefined),
		findDeletable: vi.fn().mockResolvedValue(deletable),
		deleteById: vi.fn().mockResolvedValue(undefined),
		setExtraction: vi.fn().mockResolvedValue(undefined),
	};
	const handoffs = { findById: vi.fn().mockResolvedValue(handoff) };
	const checker = fileChecker({ malwareScanner: noopMalwareScanner });
	const check = vi.spyOn(checker, "check");
	const logger = { error: vi.fn(), info: vi.fn() };
	const service = new AttachmentsService({
		attachmentsRepository: repo as unknown as IAttachmentsRepository,
		handoffsRepository: handoffs as unknown as IHandoffsRepository,
		storage: storage as unknown as IStorage | null,
		fileChecker: checker,
		attachmentReader: reader,
		logger: logger as unknown as FastifyBaseLogger,
	});
	return { service, repo, storage, check, logger };
};

const upload = (
	service: AttachmentsService,
	filename = "print.png",
	buffer = png,
) => service.upload({ handoffId: HANDOFF, filename, buffer, ip: "10.0.0.1" });

describe("AttachmentsService.upload", () => {
	it("anexo de encaminhamento inexistente é 404 e nada é gravado", async () => {
		const { service, storage, repo, check } = setup({ handoff: null });
		await expect(upload(service)).rejects.toMatchObject({ statusCode: 404 });
		expect(check).not.toHaveBeenCalled();
		expect(storage?.put).not.toHaveBeenCalled();
		expect(repo.create).not.toHaveBeenCalled();
	});

	it("grava o arquivo regravado pelo checker", async () => {
		const { service, storage, repo, check } = setup();
		const withExtra = Buffer.concat([png, Buffer.from("PK\x03\x04 extra")]);
		const out = await upload(service, "print.png", withExtra);
		expect(check).toHaveBeenCalledWith(
			expect.objectContaining({
				allowed: ["image", "pdf"],
				maxBytes: { image: 5 * 1024 * 1024, pdf: 10 * 1024 * 1024 },
			}),
		);
		const [key, body, mime] = storage?.put.mock.calls[0] ?? [];
		expect(key).toMatch(
			new RegExp(`^attachments/${HANDOFF}/[0-9a-f-]{36}\\.png$`),
		);
		expect(mime).toBe("image/png");
		expect(body.includes(Buffer.from("PK\x03\x04"))).toBe(false);
		// Linha descreve o arquivo gravado, não o recebido
		expect(repo.create).toHaveBeenCalledWith({
			handoffId: HANDOFF,
			filename: "print.png",
			mime: "image/png",
			sizeBytes: body.length,
			sha256: createHash("sha256").update(body).digest("hex"),
			r2Key: key,
			uploadedIp: "10.0.0.1",
			uploadedBy: null,
		});
		expect(out).toMatchObject({ id: "a1", handoffId: HANDOFF });
	});

	it("aceita PDF limpo", async () => {
		const { service, storage } = setup();
		await upload(service, "nota.pdf", minimalPdf());
		expect(storage?.put.mock.calls[0][2]).toBe("application/pdf");
	});

	it("arquivo recusado pelo checker é 422 e nada é gravado", async () => {
		const { service, storage, repo } = setup();
		const pdf = minimalPdf("Ola", "/OpenAction << /S /JavaScript /JS (x) >>");
		await expect(upload(service, "a.pdf", pdf)).rejects.toMatchObject({
			statusCode: 422,
		});
		await expect(
			upload(service, "a.md", Buffer.from("# x")),
		).rejects.toMatchObject({ statusCode: 422 });
		expect(storage?.put).not.toHaveBeenCalled();
		expect(repo.create).not.toHaveBeenCalled();
	});

	it("nome de arquivo acima de 255 caracteres é 422 antes do R2", async () => {
		const { service, storage } = setup();
		await expect(
			upload(service, `${"a".repeat(252)}.png`),
		).rejects.toMatchObject({ statusCode: 422 });
		expect(storage?.put).not.toHaveBeenCalled();
	});

	it("falha no R2 não grava no banco", async () => {
		const put = vi.fn().mockRejectedValue(new Error("R2 fora"));
		const { service, repo } = setup({
			storage: { put, delete: vi.fn(), signedUrl: vi.fn() },
		});
		await expect(upload(service)).rejects.toThrow("R2 fora");
		expect(repo.create).not.toHaveBeenCalled();
	});

	it("falha no banco depois do R2 registra a chave órfã e repassa o erro", async () => {
		const { service, storage, logger } = setup({
			create: vi.fn().mockRejectedValue(new Error("banco fora")),
		});
		await expect(upload(service)).rejects.toThrow("banco fora");
		const key = storage?.put.mock.calls[0][0];
		expect(logger.error).toHaveBeenCalledWith(
			expect.objectContaining({ r2Key: key }),
			expect.any(String),
		);
	});

	it("sem R2 é 503", async () => {
		const { service } = setup({ storage: null });
		await expect(upload(service)).rejects.toMatchObject({ statusCode: 503 });
	});
});

describe("AttachmentsService.list e downloadUrl", () => {
	it("lista os anexos do encaminhamento; inexistente é 404", async () => {
		const { service, repo } = setup();
		repo.findByHandoff.mockResolvedValue([{ id: "a1" }]);
		const withKey = { visitorFiles: true };
		await expect(service.list(HANDOFF, withKey)).resolves.toEqual([
			{ id: "a1" },
		]);
		// Com a chave inclui o que o visitante enviou na conversa do encaminhamento
		expect(repo.findByHandoff).toHaveBeenCalledWith(HANDOFF, CONV);
		await expect(
			setup({ handoff: null }).service.list(HANDOFF, withKey),
		).rejects.toMatchObject({ statusCode: 404 });
	});

	it("sem a chave a lista omite os arquivos do visitante", async () => {
		const { service, repo } = setup();
		await service.list(HANDOFF, { visitorFiles: false });
		expect(repo.findByHandoff).toHaveBeenCalledWith(HANDOFF, null);
	});

	it("download assina a chave com o nome original; inexistente é 404", async () => {
		const { service, repo, storage } = setup();
		await expect(
			service.downloadUrl("x", { visitorFiles: false }),
		).rejects.toMatchObject({ statusCode: 404 });
		repo.findById.mockResolvedValue({
			r2Key: "attachments/k.png",
			filename: "print.png",
			conversationId: null,
		});
		// Anexo do analista continua público
		await expect(
			service.downloadUrl("a1", { visitorFiles: false }),
		).resolves.toBe("https://signed");
		expect(storage?.signedUrl).toHaveBeenCalledWith(
			"attachments/k.png",
			"print.png",
		);
	});

	it("arquivo do visitante sem a chave é 404 e nada é assinado; com a chave baixa", async () => {
		const { service, repo, storage } = setup();
		repo.findById.mockResolvedValue({
			r2Key: "conversations/c/k.png",
			filename: "extrato.png",
			conversationId: CONV,
		});
		await expect(
			service.downloadUrl("a1", { visitorFiles: false }),
		).rejects.toMatchObject({ statusCode: 404 });
		expect(storage?.signedUrl).not.toHaveBeenCalled();
		await expect(
			service.downloadUrl("a1", { visitorFiles: true }),
		).resolves.toBe("https://signed");
	});
});

const toConversation = (service: AttachmentsService, filename = "print.png") =>
	service.uploadToConversation({
		conversationId: CONV,
		filename,
		buffer: png,
		ip: "10.0.0.2",
	});

describe("AttachmentsService.uploadToConversation", () => {
	it("grava em conversations/<id>/ com conversationId e IP, sem handoffId, mesmo sem trocas", async () => {
		const { service, storage, repo } = setup();
		await toConversation(service);
		expect(storage?.put.mock.calls[0][0]).toMatch(
			new RegExp(`^conversations/${CONV}/[0-9a-f-]{36}\\.png$`),
		);
		const row = repo.create.mock.calls[0][0];
		expect(row).toMatchObject({ conversationId: CONV, uploadedIp: "10.0.0.2" });
		expect(row.handoffId).toBeUndefined();
	});

	it("sem leitor (sem ASSISTANT_URL) grava indisponivel e não pede leitura", async () => {
		const { service, repo } = setup();
		await toConversation(service);
		expect(repo.create.mock.calls[0][0].extraction).toEqual({
			status: "indisponivel",
			data: null,
		});
		expect(repo.setExtraction).not.toHaveBeenCalled();
	});

	it("com leitor grava pendente, responde sem esperar e depois grava a leitura", async () => {
		let finish: (v: unknown) => void = () => {};
		const read = vi.fn(
			() =>
				new Promise((resolve) => {
					finish = resolve;
				}),
		);
		const { service, repo } = setup({
			reader: { enabled: true, read } as unknown as IAttachmentReader,
		});
		const row = await toConversation(service);
		expect(row.extraction).toEqual({ status: "pendente", data: null });
		expect(read).toHaveBeenCalledWith({ id: "a1", mime: "image/png" });
		expect(repo.setExtraction).not.toHaveBeenCalled();
		const lido = { status: "lido", data: { tipoDocumento: "outro" } };
		finish(lido);
		await vi.waitFor(() =>
			expect(repo.setExtraction).toHaveBeenCalledWith("a1", lido),
		);
	});

	it("falha ao gravar a leitura só é registrada (nunca derruba o processo)", async () => {
		const { service, repo, logger } = setup();
		repo.setExtraction.mockRejectedValue(new Error("db down"));
		await expect(service.readFile("a1", "image/png")).resolves.toBeUndefined();
		expect(logger.error).toHaveBeenCalled();
	});

	it("arquivo recusado é 422 e nada é gravado", async () => {
		const { service, storage, repo } = setup();
		await expect(toConversation(service, "a.exe")).rejects.toMatchObject({
			statusCode: 422,
		});
		expect(storage?.put).not.toHaveBeenCalled();
		expect(repo.create).not.toHaveBeenCalled();
	});

	it.each([
		["conversa encerrada", { ended: true }, 409, "CONVERSATION_ENDED"],
		["limite de 5 arquivos", { files: 5 }, 409, "ATTACHMENT_LIMIT"],
	])("%s: %i %s e nada é gravado", async (_, patch, statusCode, code) => {
		const { service, storage, check } = setup({
			conversation: {
				ended: false,
				files: 0,
				openHandoff: false,
				...patch,
			},
		});
		await expect(toConversation(service)).rejects.toMatchObject({
			statusCode,
			code,
		});
		expect(check).not.toHaveBeenCalled();
		expect(storage?.put).not.toHaveBeenCalled();
	});
});

describe("AttachmentsService.endConversation", () => {
	const files = [
		{ id: "f1", r2Key: "conversations/c/1.png", filename: "ficha.png" },
		{ id: "f2", r2Key: "conversations/c/2.pdf", filename: "origem.pdf" },
	];

	it("encerra e apaga do R2 e depois do banco, só da conversa", async () => {
		const { service, repo, storage } = setup({ deletable: files });
		await expect(service.endConversation(CONV)).resolves.toEqual({
			deleted: 2,
			keptForHandoff: 0,
			pending: 0,
			deletedFiles: ["ficha.png", "origem.pdf"],
			keptFiles: [],
		});
		expect(repo.markEnded).toHaveBeenCalledWith(CONV);
		expect(repo.findDeletable).toHaveBeenCalledWith(
			expect.objectContaining({ conversationId: CONV }),
		);
		expect(storage?.delete.mock.calls.map(([k]) => k)).toEqual([
			"conversations/c/1.png",
			"conversations/c/2.pdf",
		]);
		expect(repo.deleteById.mock.calls.map(([id]) => id)).toEqual(["f1", "f2"]);
		// R2 antes do banco
		expect(storage?.delete.mock.invocationCallOrder[0]).toBeLessThan(
			repo.deleteById.mock.invocationCallOrder[0],
		);
	});

	it("é idempotente: encerrar de novo sem arquivos devolve zeros", async () => {
		const { service } = setup({
			conversation: { ended: true, files: 0, openHandoff: false },
		});
		await expect(service.endConversation(CONV)).resolves.toEqual({
			deleted: 0,
			keptForHandoff: 0,
			pending: 0,
			deletedFiles: [],
			keptFiles: [],
		});
	});

	it("com encaminhamento aberto mantém os arquivos e diz quantos e quais", async () => {
		const { service, repo, storage } = setup({
			conversation: { ended: false, files: 3, openHandoff: true },
			filenames: ["ficha.pdf", "comprovante.png", "origem.pdf"],
		});
		await expect(service.endConversation(CONV)).resolves.toEqual({
			deleted: 0,
			keptForHandoff: 3,
			pending: 0,
			deletedFiles: [],
			keptFiles: ["ficha.pdf", "comprovante.png", "origem.pdf"],
		});
		expect(repo.markEnded).toHaveBeenCalledWith(CONV);
		expect(storage?.delete).not.toHaveBeenCalled();
		expect(repo.deleteById).not.toHaveBeenCalled();
	});

	it("conversa só com arquivos (sem trocas) encerra e apaga", async () => {
		const { service, repo } = setup({ deletable: files });
		await expect(service.endConversation(CONV)).resolves.toMatchObject({
			deleted: 2,
			keptForHandoff: 0,
			pending: 0,
		});
		expect(repo.markEnded).toHaveBeenCalledWith(CONV);
	});

	it("falha no R2 não apaga a linha: fica pendente para a faxina", async () => {
		const del = vi
			.fn()
			.mockRejectedValueOnce(new Error("R2 fora"))
			.mockResolvedValue(undefined);
		const { service, repo, logger } = setup({
			deletable: files,
			storage: { put: vi.fn(), delete: del, signedUrl: vi.fn() },
		});
		await expect(service.endConversation(CONV)).resolves.toEqual({
			deleted: 1,
			keptForHandoff: 0,
			pending: 1,
			deletedFiles: ["origem.pdf"],
			keptFiles: [],
		});
		expect(repo.deleteById.mock.calls.map(([id]) => id)).toEqual(["f2"]);
		expect(logger.error).toHaveBeenCalledWith(
			expect.objectContaining({ r2Key: "conversations/c/1.png" }),
			expect.any(String),
		);
	});
});

describe("AttachmentsService.purgeInactive e purgeConversation", () => {
	it("faxina pede ao banco só o elegível, com o corte de 2 h, e apaga", async () => {
		const { service, repo, storage } = setup({
			deletable: [{ id: "f1", r2Key: "conversations/c/1.png" }],
		});
		await service.purgeInactive();
		const filter = repo.findDeletable.mock.calls[0][0];
		expect(filter.conversationId).toBeUndefined();
		expect(filter.inactiveHours).toBe(2);
		expect(storage?.delete).toHaveBeenCalledWith("conversations/c/1.png");
		expect(repo.deleteById).toHaveBeenCalledWith("f1");
	});

	it("nunca lança: erro do banco só é registrado", async () => {
		const { service, repo, logger } = setup();
		repo.findDeletable.mockRejectedValue(new Error("banco fora"));
		await expect(service.purgeInactive()).resolves.toBeUndefined();
		await expect(service.purgeConversation(CONV)).resolves.toBeUndefined();
		expect(logger.error).toHaveBeenCalledTimes(2);
	});
});
