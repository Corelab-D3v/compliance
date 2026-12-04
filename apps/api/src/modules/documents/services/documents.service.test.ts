import { describe, expect, it, vi } from "vitest";
import type { IReindexNotifier } from "@/infra/assistant/reindex-notifier.js";
import { CacheService } from "@/infra/cache/cache.service.js";
import {
	fileChecker,
	noopMalwareScanner,
} from "@/infra/security/file-checks.js";
import type { IStorage } from "@/infra/storage/r2.js";
import type { IDocumentsRepository } from "@/modules/documents/interfaces/documents.repository.interface.js";
import { fakeRedis } from "@/testing/fake-redis.js";
import { minimalPdf } from "@/testing/pdf-fixtures.js";
import { DocumentsService } from "./documents.service.js";

const checker = fileChecker({ malwareScanner: noopMalwareScanner });

const V3 =
	"# Regulamento da Estrutura Horizonte — FICTÍCIO\n\nVersão: 3.0. Vigência no cenário: a partir de 01/12/2026.\n\n## 7.2 Resgate\nA partir de 15 dias.";

const setup = (
	over: Partial<Record<keyof IDocumentsRepository, unknown>> = {},
	cache = new CacheService({ redis: null }),
) => {
	const saved: unknown[] = [];
	const repo = {
		findActiveBySha: vi.fn().mockResolvedValue(null),
		// Fake da transação: grava só se o write no storage passar
		createVersion: vi.fn(
			async (row: Record<string, unknown>, write: () => Promise<void>) => {
				await write();
				saved.push(row);
				return {
					id: "d1",
					...row,
					active: true,
					createdAt: new Date(),
					deactivatedAt: null,
				};
			},
		),
		...over,
	};
	const storage = {
		put: vi.fn().mockResolvedValue(undefined),
		signedUrl: vi.fn(),
	};
	const notifier = { reindex: vi.fn().mockResolvedValue(undefined) };
	const pdfText = vi.fn();
	const service = new DocumentsService({
		documentsRepository: repo as unknown as IDocumentsRepository,
		storage: storage as unknown as IStorage,
		reindexNotifier: notifier as unknown as IReindexNotifier,
		pdfText,
		fileChecker: checker,
		cache,
	});
	return { repo, storage, notifier, pdfText, service, saved };
};

const md = (s: string) => Buffer.from(s, "utf8");

describe("DocumentsService.upload", () => {
	it("grava versão nova no R2 e no banco e avisa o assistente", async () => {
		const { service, storage, notifier, saved } = setup();
		const res = await service.upload({
			filename: "regulamento-v3.md",
			buffer: md(V3),
			ip: "200.1.2.3",
		});
		expect(res.created).toBe(true);
		expect(saved[0]).toMatchObject({
			title: "Regulamento da Estrutura Horizonte — FICTÍCIO",
			version: "3.0",
			validFrom: "2026-12-01",
			validTo: null,
			format: "md",
			uploadedIp: "200.1.2.3",
		});
		expect(storage.put).toHaveBeenCalledWith(
			expect.stringMatching(/^documents\/[0-9a-f]{64}\.md$/),
			expect.any(Buffer),
			"text/markdown; charset=utf-8",
		);
		expect(notifier.reindex).toHaveBeenCalled();
	});

	it("mesmo arquivo devolve o existente sem gravar", async () => {
		const existing = { id: "old" };
		const { service, repo, storage } = setup({
			findActiveBySha: vi.fn().mockResolvedValue(existing),
		});
		const res = await service.upload({
			filename: "regulamento-v3.md",
			buffer: md(V3),
			ip: null,
		});
		expect(res).toEqual({ document: existing, created: false });
		expect(repo.createVersion).not.toHaveBeenCalled();
		expect(storage.put).not.toHaveBeenCalled();
	});

	it("documento sem FICTÍCIO é 422 e nada vai para o R2", async () => {
		const { service, storage } = setup();
		await expect(
			service.upload({
				filename: "x.md",
				buffer: md(V3.replace(" — FICTÍCIO", "")),
				ip: null,
			}),
		).rejects.toMatchObject({ statusCode: 422 });
		expect(storage.put).not.toHaveBeenCalled();
	});

	it("extensão fora da lista, Markdown com byte nulo ou grande demais é 422", async () => {
		const { service } = setup();
		for (const [filename, buffer] of [
			["virus.exe", md("MZ")],
			["a.md", Buffer.from([0x23, 0x00, 0x41])],
			["big.md", Buffer.alloc(200 * 1024 + 1, 0x61)],
		] as const) {
			await expect(
				service.upload({ filename, buffer, ip: null }),
			).rejects.toMatchObject({ statusCode: 422 });
		}
	});

	// O parser aceita, mas o banco recusaria (data inválida, varchar curto): vira 422 legível, não 500
	it.each([
		[
			"data impossível",
			"regulamento-v3.md",
			V3.replace("01/12/2026", "31/02/2026"),
			/31\/02\/2026/,
		],
		[
			"vigência que termina antes de começar",
			"regulamento-v3.md",
			V3.replace("a partir de 01/12/2026", "01/12/2026 a 30/11/2026"),
			/termina antes de começar/,
		],
		[
			"versão com mais de 20 caracteres",
			"regulamento-v3.md",
			V3.replace("Versão: 3.0.", `Versão: 3.${"0".repeat(20)}.`),
			/[Vv]ersão/,
		],
		[
			"título com mais de 255 caracteres",
			"regulamento-v3.md",
			V3.replace("Horizonte", "H".repeat(260)),
			/[Tt]ítulo/,
		],
		[
			"nome de arquivo com mais de 255 caracteres",
			`${"a".repeat(253)}.md`,
			V3,
			/[Nn]ome do arquivo/,
		],
	])("%s é 422 e nada é gravado", async (_, filename, text, message) => {
		const { service, repo, storage } = setup();
		await expect(
			service.upload({ filename, buffer: md(text), ip: null }),
		).rejects.toMatchObject({ statusCode: 422, message });
		expect(repo.createVersion).not.toHaveBeenCalled();
		expect(storage.put).not.toHaveBeenCalled();
	});

	it("PDF sem texto é 422", async () => {
		const { service, pdfText } = setup();
		pdfText.mockResolvedValue("   ");
		await expect(
			service.upload({
				filename: "scan.pdf",
				buffer: minimalPdf(),
				ip: null,
			}),
		).rejects.toMatchObject({ statusCode: 422 });
	});

	it("PDF com JavaScript não vira documento", async () => {
		const { service, repo, storage, pdfText } = setup();
		pdfText.mockResolvedValue(V3);
		await expect(
			service.upload({
				filename: "regulamento-v3.pdf",
				buffer: minimalPdf(
					"Ola",
					"/OpenAction << /S /JavaScript /JS (app.alert(1)) >>",
				),
				ip: null,
			}),
		).rejects.toMatchObject({
			statusCode: 422,
			message: expect.stringMatching(/PDF recusado/),
		});
		expect(pdfText).not.toHaveBeenCalled();
		expect(repo.findActiveBySha).not.toHaveBeenCalled();
		expect(repo.createVersion).not.toHaveBeenCalled();
		expect(storage.put).not.toHaveBeenCalled();
	});

	it("arquivo .pdf que não é PDF é 422", async () => {
		const { service } = setup();
		await expect(
			service.upload({ filename: "fake.pdf", buffer: md(V3), ip: null }),
		).rejects.toMatchObject({ statusCode: 422 });
	});

	it("falha no R2 não grava no banco", async () => {
		const { service, storage, saved, notifier } = setup();
		storage.put.mockRejectedValue(new Error("R2 down"));
		await expect(
			service.upload({
				filename: "regulamento-v3.md",
				buffer: md(V3),
				ip: null,
			}),
		).rejects.toThrow("R2 down");
		expect(saved).toHaveLength(0);
		expect(notifier.reindex).not.toHaveBeenCalled();
	});

	it("sem R2 configurado é 503", async () => {
		const s = new DocumentsService({
			documentsRepository: {} as IDocumentsRepository,
			storage: null,
			reindexNotifier: { reindex: vi.fn() },
			pdfText: vi.fn(),
			fileChecker: checker,
			cache: new CacheService({ redis: null }),
		});
		await expect(
			s.upload({ filename: "a.md", buffer: md(V3), ip: null }),
		).rejects.toMatchObject({ statusCode: 503 });
	});

	it("cacheia a lista por filtro/página; publicar ou desativar invalida", async () => {
		const findAll = vi.fn().mockResolvedValue({ rows: [], total: 0 });
		const setActive = vi.fn().mockResolvedValue({ id: "d1" });
		const { service } = setup(
			{ findAll, setActive },
			new CacheService({ redis: fakeRedis() }),
		);
		const q = { active: true, page: 1, limit: 20 };
		await service.list(q);
		await service.list(q);
		expect(findAll).toHaveBeenCalledTimes(1);
		await service.list({ ...q, active: false });
		expect(findAll).toHaveBeenCalledTimes(2);
		// A busca tem chave própria: nunca devolve a lista sem filtro
		await service.list({ ...q, active: false, q: "resgate" });
		expect(findAll).toHaveBeenCalledTimes(3);
		expect(findAll).toHaveBeenLastCalledWith(
			expect.objectContaining({ q: "resgate" }),
		);

		await service.upload({ filename: "v3.md", buffer: md(V3), ip: null });
		await service.list(q);
		expect(findAll).toHaveBeenCalledTimes(4);

		await service.setActive("d1", false, "admin-1");
		await service.list(q);
		expect(findAll).toHaveBeenCalledTimes(5);
	});
});
