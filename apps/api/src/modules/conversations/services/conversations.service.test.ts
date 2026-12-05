import { describe, expect, it, vi } from "vitest";
import { NotFoundError } from "@/core/errors/index.js";
import type { IConversationsRepository } from "@/modules/conversations/interfaces/conversations.repository.interface.js";
import { ConversationsService } from "./conversations.service.js";

const id = "0b6f3a52-6a3f-4f1e-9d0e-2f3a1c7b9e11";
const build = (
	repo: Partial<Record<keyof IConversationsRepository, unknown>>,
) =>
	new ConversationsService({
		conversationsRepository: {
			contextFiles: vi.fn().mockResolvedValue([]),
			...repo,
		} as unknown as IConversationsRepository,
	});

describe("ConversationsService", () => {
	it("context traz os arquivos do mesmo IP com a leitura; sem leitura → indisponivel", async () => {
		const lido = {
			status: "lido",
			data: {
				tipoDocumento: "ficha_cadastral",
				campos: { nome: "Rafael" },
				legivel: true,
				alertas: [],
			},
		};
		const contextFiles = vi.fn().mockResolvedValue([
			{ filename: "ficha.pdf", extraction: lido },
			{ filename: "antigo.png", extraction: null },
		]);
		const { files } = await build({
			recentContext: vi.fn().mockResolvedValue([]),
			contextFiles,
		}).context(id, "200.1.2.3");
		expect(contextFiles).toHaveBeenCalledWith(id, "200.1.2.3");
		expect(files).toEqual([
			{ filename: "ficha.pdf", ...lido },
			{ filename: "antigo.png", status: "indisponivel", data: null },
		]);
	});

	it("context pede 3 trocas em 30 min e corta a resposta em 500 caracteres", async () => {
		const recentContext = vi
			.fn()
			.mockResolvedValue([
				{ question: "q", answer: "a".repeat(800), action: "responder" },
			]);
		const { turns } = await build({ recentContext }).context(id, "200.1.2.3");
		expect(recentContext).toHaveBeenCalledWith(id, "200.1.2.3", {
			limit: 3,
			minutes: 30,
		});
		expect(turns[0].answer).toHaveLength(500);
	});

	it("context leva a resposta da equipe marcada (cortada em 500) só onde há uma", async () => {
		const recentContext = vi.fn().mockResolvedValue([
			{
				question: "Posso resgatar antes?",
				answer: "Vou encaminhar.",
				action: "abster_e_encaminhar",
				teamReply: "e".repeat(800),
			},
			{ question: "q2", answer: "a2", action: "responder", teamReply: null },
		]);
		const { turns } = await build({ recentContext }).context(id, "200.1.2.3");
		expect(turns[0].teamReply).toHaveLength(500);
		expect(turns[1]).toEqual({
			question: "q2",
			answer: "a2",
			action: "responder",
		});
	});

	it("context leva a decisão da equipe e a data só com a resposta final", async () => {
		const at = new Date("2026-12-05T13:00:00Z");
		const recentContext = vi.fn().mockResolvedValue([
			{
				question: "Meu cadastro foi aprovado?",
				answer: "Vou encaminhar.",
				action: "abster_e_encaminhar",
				teamReply: "Conferimos seus documentos e seu cadastro foi aprovado.",
				teamDecision: "aprovado",
				teamResolvedAt: at,
			},
			{
				question: "q2",
				answer: "a2",
				action: "abster_e_encaminhar",
				teamReply: null,
				teamDecision: null,
				teamResolvedAt: null,
			},
		]);
		const { turns } = await build({ recentContext }).context(id, "200.1.2.3");
		expect(turns[0]).toMatchObject({
			teamDecision: "aprovado",
			teamResolvedAt: at,
		});
		expect(turns[1]).toEqual({
			question: "q2",
			answer: "a2",
			action: "abster_e_encaminhar",
		});
	});

	it("context com replyTo busca a troca citada (mesma conversa e IP) e corta como as outras", async () => {
		const recentContext = vi.fn().mockResolvedValue([]);
		const quotedTurn = vi.fn().mockResolvedValue({
			question: "Qual o prazo?",
			answer: "a".repeat(800),
			action: "abster_e_encaminhar",
			teamReply: "Resposta da equipe",
		});
		const ctx = await build({ recentContext, quotedTurn }).context(
			id,
			"200.1.2.3",
			"6e1d8f2a-4c1b-4d58-8a62-1a2b3c4d5e6f",
		);
		expect(quotedTurn).toHaveBeenCalledWith(
			id,
			"200.1.2.3",
			"6e1d8f2a-4c1b-4d58-8a62-1a2b3c4d5e6f",
		);
		expect(ctx.quoted?.answer).toHaveLength(500);
		expect(ctx.quoted?.teamReply).toBe("Resposta da equipe");
	});

	it("context com replyTo de outra conversa (ou outro IP) não traz quoted; sem replyTo nem consulta", async () => {
		const recentContext = vi.fn().mockResolvedValue([]);
		const quotedTurn = vi.fn().mockResolvedValue(null);
		expect(
			await build({ recentContext, quotedTurn }).context(
				id,
				"200.1.2.3",
				"6e1d8f2a-4c1b-4d58-8a62-1a2b3c4d5e6f",
			),
		).toEqual({ turns: [], files: [] });
		quotedTurn.mockClear();
		await build({ recentContext, quotedTurn }).context(id, "200.1.2.3");
		expect(quotedTurn).not.toHaveBeenCalled();
	});

	it("context sem IP de quem pergunta é vazio, sem consultar o banco", async () => {
		const recentContext = vi.fn();
		expect(await build({ recentContext }).context(id, undefined)).toEqual({
			turns: [],
			files: [],
		});
		expect(recentContext).not.toHaveBeenCalled();
	});

	it("getById sem trocas é NotFound; com trocas traz início e fim", async () => {
		await expect(
			build({
				getTurns: vi.fn().mockResolvedValue([]),
				handoffsOf: vi.fn().mockResolvedValue([]),
			}).getById(id),
		).rejects.toBeInstanceOf(NotFoundError);

		const a = { id: "a", createdAt: new Date("2026-11-28T12:00:00Z") };
		const b = { id: "b", createdAt: new Date("2026-11-28T12:05:00Z") };
		const conv = await build({
			getTurns: vi.fn().mockResolvedValue([a, b]),
			handoffsOf: vi.fn().mockResolvedValue([]),
		}).getById(id);
		expect(conv).toMatchObject({
			id,
			startedAt: a.createdAt,
			lastAt: b.createdAt,
		});
		expect(conv.turns).toEqual([a, b]);
	});

	const t1 = new Date("2026-11-28T12:00:00Z");
	const t2 = new Date("2026-11-28T13:00:00Z");
	const resolved = {
		interactionId: "a",
		status: "resolved",
		resolution: "Sim, com carência de 60 dias.",
		decision: "aprovado",
		resolvedAt: t2,
		updatedAt: t2,
	};
	const open = {
		interactionId: "c",
		status: "pending",
		resolution: null,
		decision: null,
		resolvedAt: null,
		updatedAt: t1,
	};

	it("getById põe a resposta da equipe na ordem das trocas; aberta aguarda sem texto", async () => {
		const turns = ["a", "b", "c"].map((tid) => ({ id: tid, createdAt: t1 }));
		const handoffsOf = vi.fn().mockResolvedValue([
			resolved,
			// Troca fora das 100 mostradas: não aparece
			{ ...open, interactionId: "antiga" },
			open,
		]);
		const conv = await build({
			getTurns: vi.fn().mockResolvedValue(turns),
			handoffsOf,
		}).getById(id, "user-1");
		expect(handoffsOf).toHaveBeenCalledWith(id, "user-1");
		expect(conv.teamReplies).toEqual([
			{
				type: "equipe",
				interactionId: "a",
				status: "respondida",
				text: "Sim, com carência de 60 dias.",
				decision: "aprovado",
				resolvedAt: t2,
				updatedAt: t2,
			},
			{
				type: "equipe",
				interactionId: "c",
				status: "aguardando_equipe",
				text: null,
				decision: null,
				resolvedAt: null,
				updatedAt: t1,
			},
		]);
	});

	it("encaminhamento reaberto volta a aguardar e esconde a resolução antiga", async () => {
		const handoffsOf = vi
			.fn()
			.mockResolvedValue([{ ...resolved, status: "in_progress" }]);
		const { data } = await build({ handoffsOf }).teamReplies(id);
		expect(data[0]).toMatchObject({
			status: "aguardando_equipe",
			text: null,
			decision: null,
			resolvedAt: null,
		});
	});

	it("teamReplies com since traz só o que mudou e conta os abertos", async () => {
		const handoffsOf = vi.fn().mockResolvedValue([resolved, open]);
		const before = Date.now();
		const res = await build({ handoffsOf }).teamReplies(
			id,
			new Date("2026-11-28T12:30:00Z"),
		);
		expect(handoffsOf).toHaveBeenCalledWith(id, undefined);
		expect(res.waiting).toBe(1);
		expect(res.data.map((r) => r.interactionId)).toEqual(["a"]);
		expect(res.checkedAt.getTime()).toBeGreaterThanOrEqual(before);
		// since inclusivo; sem since, todos
		expect((await build({ handoffsOf }).teamReplies(id, t2)).data).toHaveLength(
			1,
		);
		expect((await build({ handoffsOf }).teamReplies(id)).data).toHaveLength(2);
	});

	it("list monta o meta da paginação", async () => {
		const list = vi.fn().mockResolvedValue({ rows: [], total: 21 });
		const res = await build({ list }).list({ page: 2, limit: 10 });
		expect(list).toHaveBeenCalledWith({ page: 2, limit: 10 });
		expect(res.meta).toEqual({ total: 21, page: 2, limit: 10, totalPages: 3 });
	});
});
