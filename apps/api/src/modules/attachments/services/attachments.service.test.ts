import { createHash } from "node:crypto";
import type { FastifyBaseLogger } from "fastify";
import { Jimp } from "jimp";
import { beforeAll, describe, expect, it, vi } from "vitest";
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

let png: Buffer;
beforeAll(async () => {
	png = await new Jimp({ width: 4, height: 4, color: 0xff0000ff }).getBuffer(
		"image/png",
	);
});

const setup = ({
	handoff = { id: HANDOFF } as unknown,
	storage = {
		put: vi.fn().mockResolvedValue(undefined),
		signedUrl: vi.fn().mockResolvedValue("https://signed"),
	} as Record<string, ReturnType<typeof vi.fn>> | null,
	create = vi.fn(async (row: Record<string, unknown>) => ({
		id: "a1",
		...row,
		createdAt: new Date(),
	})),
} = {}) => {
	const repo = {
		create,
		findByHandoff: vi.fn().mockResolvedValue([]),
		findById: vi.fn().mockResolvedValue(null),
	};
	const handoffs = { findById: vi.fn().mockResolvedValue(handoff) };
	const checker = fileChecker({ malwareScanner: noopMalwareScanner });
	const check = vi.spyOn(checker, "check");
	const logger = { error: vi.fn() };
	const service = new AttachmentsService({
		attachmentsRepository: repo as unknown as IAttachmentsRepository,
		handoffsRepository: handoffs as unknown as IHandoffsRepository,
		storage: storage as unknown as IStorage | null,
		fileChecker: checker,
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
			storage: { put, signedUrl: vi.fn() },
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
		await expect(service.list(HANDOFF)).resolves.toEqual([{ id: "a1" }]);
		expect(repo.findByHandoff).toHaveBeenCalledWith(HANDOFF);
		await expect(
			setup({ handoff: null }).service.list(HANDOFF),
		).rejects.toMatchObject({ statusCode: 404 });
	});

	it("download assina a chave com o nome original; inexistente é 404", async () => {
		const { service, repo, storage } = setup();
		await expect(service.downloadUrl("x")).rejects.toMatchObject({
			statusCode: 404,
		});
		repo.findById.mockResolvedValue({
			r2Key: "attachments/k.png",
			filename: "print.png",
		});
		await expect(service.downloadUrl("a1")).resolves.toBe("https://signed");
		expect(storage?.signedUrl).toHaveBeenCalledWith(
			"attachments/k.png",
			"print.png",
		);
	});
});
