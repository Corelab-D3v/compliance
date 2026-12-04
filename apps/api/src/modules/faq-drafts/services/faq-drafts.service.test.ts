import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	ConflictError,
	NotFoundError,
	UnprocessableError,
} from "@/core/errors/index.js";
import type { FaqDraftRow } from "@/infra/db/schema/index.js";
import type { IDocumentsService } from "@/modules/documents/interfaces/documents.service.interface.js";
import type { IFaqDraftsRepository } from "@/modules/faq-drafts/interfaces/faq-drafts.repository.interface.js";
import { FaqDraftsService } from "./faq-drafts.service.js";

const FAQ_TEXT = `# Perguntas frequentes da Estrutura Horizonte — FICTÍCIO

Versão: 1.1. Vigência no cenário: a partir de 01/10/2026.

## 4.9 Como sei se uma mensagem veio mesmo da equipe?

Use só os canais oficiais.
`;

const draft = (over: Partial<FaqDraftRow>): FaqDraftRow => ({
	id: "d1",
	handoffId: "h1",
	question: "Qual o prazo de liquidação?",
	answer: "D+2, pela prática da equipe.",
	status: "rascunho",
	item: null,
	documentId: null,
	createdBy: "admin-1",
	updatedBy: "admin-1",
	createdAt: new Date("2026-12-01T10:00:00Z"),
	updatedAt: new Date("2026-12-01T10:00:00Z"),
	...over,
});

describe("FaqDraftsService", () => {
	const repo = {
		findAll: vi.fn(),
		findById: vi.fn(),
		findByIds: vi.fn(),
		create: vi.fn(),
		update: vi.fn(),
		markApproved: vi.fn(),
	};
	const documents = { corpus: vi.fn(), upload: vi.fn() };
	const service = new FaqDraftsService({
		faqDraftsRepository: repo as unknown as IFaqDraftsRepository,
		documentsService: documents as unknown as IDocumentsService,
	});

	beforeEach(() => {
		vi.resetAllMocks();
		vi.useFakeTimers();
		// 04/12/2026 em São Paulo
		vi.setSystemTime(new Date("2026-12-04T15:00:00Z"));
		documents.corpus.mockResolvedValue([
			{
				filename: "regulamento-v2.md",
				title: "Regulamento — FICTÍCIO",
				version: "2",
				validFrom: "2026-10-01",
				validTo: null,
				text: "",
			},
			{
				filename: "faq-v1.md",
				title: "Perguntas frequentes da Estrutura Horizonte — FICTÍCIO",
				version: "1.1",
				validFrom: "2026-10-01",
				validTo: null,
				text: FAQ_TEXT,
			},
		]);
		documents.upload.mockResolvedValue({
			document: { id: "doc-12" },
			created: true,
		});
		repo.markApproved.mockImplementation(
			async (items: { id: string; item: string }[]) =>
				items.map(({ id, item }) =>
					draft({ id, item, status: "aprovado", documentId: "doc-12" }),
				),
		);
	});
	afterEach(() => vi.useRealTimers());

	it("criar guarda o autor e devolve sem uid, com aviso de dado pessoal", async () => {
		repo.create.mockResolvedValue(
			draft({ answer: "Fale com o Sr. Pedro: pedro@x.com" }),
		);
		const out = await service.create(
			{ handoffId: "h1", question: "Q?", answer: "a" },
			"admin-1",
		);
		expect(repo.create).toHaveBeenCalledWith({
			handoffId: "h1",
			question: "Q?",
			answer: "a",
			by: "admin-1",
		});
		expect(out).not.toHaveProperty("createdBy");
		expect(out.personalData.map((p) => p.kind)).toEqual(["e-mail", "nome"]);
	});

	it("editar e descartar: só rascunho muda; decidido é 409, inexistente 404", async () => {
		repo.update.mockResolvedValueOnce(draft({ answer: "novo" }));
		expect(
			(await service.update("d1", { answer: "novo" }, "admin-1")).answer,
		).toBe("novo");

		repo.update.mockResolvedValue(null);
		repo.findById.mockResolvedValueOnce(draft({ status: "descartado" }));
		await expect(
			service.update("d1", { status: "descartado" }, "admin-1"),
		).rejects.toBeInstanceOf(ConflictError);
		repo.findById.mockResolvedValueOnce(null);
		await expect(
			service.update("dx", { answer: "x" }, "admin-1"),
		).rejects.toBeInstanceOf(NotFoundError);
	});

	it("aprovar sobe o FAQ v1.2 com os itens na ordem em que foram propostos e marca os rascunhos", async () => {
		repo.findByIds.mockResolvedValue([
			draft({
				id: "d2",
				question: "posso transferir cotas?",
				answer: "Não.",
				createdAt: new Date("2026-12-02T10:00:00Z"),
			}),
			draft({ id: "d1" }),
		]);
		const out = await service.publish(
			["d1", "d2", "d1"],
			"admin-1",
			"10.0.0.1",
		);

		expect(repo.findByIds).toHaveBeenCalledWith(["d1", "d2"]);
		const [{ filename, buffer, ip, by }] = documents.upload.mock.calls[0];
		expect({ filename, ip, by }).toEqual({
			filename: "faq-v1.2.md",
			ip: "10.0.0.1",
			by: "admin-1",
		});
		const text = buffer.toString("utf8");
		expect(text).toContain(
			"Versão: 1.2. Vigência no cenário: a partir de 04/12/2026.",
		);
		expect(text).toMatch(
			/## 4\.10 Qual o prazo de liquidação\?\n\nD\+2[\s\S]*## 4\.11 Posso transferir cotas\?\n\nNão\./,
		);
		expect(repo.markApproved).toHaveBeenCalledWith(
			[
				{ id: "d1", item: "4.10" },
				{ id: "d2", item: "4.11" },
			],
			"doc-12",
			"admin-1",
		);
		expect(out.drafts.map((d) => [d.item, d.status])).toEqual([
			["4.10", "aprovado"],
			["4.11", "aprovado"],
		]);
	});

	it("aprovar recusa antes de publicar: id que não existe, já decidido, dado pessoal, FAQ com versão de hoje", async () => {
		repo.findByIds.mockResolvedValueOnce([]);
		await expect(service.publish(["dx"], "a", null)).rejects.toBeInstanceOf(
			NotFoundError,
		);

		repo.findByIds.mockResolvedValueOnce([draft({ status: "aprovado" })]);
		await expect(service.publish(["d1"], "a", null)).rejects.toBeInstanceOf(
			ConflictError,
		);

		repo.findByIds.mockResolvedValueOnce([
			draft({ answer: "CPF 123.456.789-09" }),
		]);
		await expect(service.publish(["d1"], "a", null)).rejects.toBeInstanceOf(
			UnprocessableError,
		);

		repo.findByIds.mockResolvedValueOnce([draft({})]);
		documents.corpus.mockResolvedValueOnce([
			{
				filename: "faq-v1.2.md",
				title: "Perguntas frequentes — FICTÍCIO",
				version: "1.2",
				validFrom: "2026-12-04",
				validTo: null,
				text: FAQ_TEXT,
			},
		]);
		await expect(service.publish(["d1"], "a", null)).rejects.toThrow(
			/já ganhou uma versão hoje/,
		);

		repo.findByIds.mockResolvedValueOnce([
			draft({ answer: "Veja\n## 5.1 Outra\nx" }),
		]);
		await expect(service.publish(["d1"], "a", null)).rejects.toBeInstanceOf(
			UnprocessableError,
		);

		expect(documents.upload).not.toHaveBeenCalled();
		expect(repo.markApproved).not.toHaveBeenCalled();
	});
});
