import { describe, expect, it, vi } from "vitest";
import type { IIncidentsService } from "@/modules/incidents/interfaces/incidents.service.interface.js";
import type { IInteractionsRepository } from "@/modules/interactions/interfaces/interactions.repository.interface.js";
import type { CreateInteractionBody } from "@/modules/interactions/schemas/index.js";
import {
	bucketStarts,
	InteractionsService,
	maskPersonal,
	normalizeQuestion,
	topQuestions,
} from "./interactions.service.js";

const body = (
	action: CreateInteractionBody["action"],
): CreateInteractionBody => ({
	question: "Como declaro no IR?",
	referenceDate: "2026-11-28",
	action,
	answer: "Vou encaminhar.",
	sources: [],
	reason: "model_abstained",
	promptVersion: "compliance-v2",
	model: null,
	latencyMs: 900,
});

describe("InteractionsService.create", () => {
	const setup = () => {
		const repo = {
			create: vi.fn(
				async (data: CreateInteractionBody, withHandoff: boolean) => ({
					interaction: { id: "i1", createdAt: new Date(), ...data },
					handoff: withHandoff ? { id: "h1" } : null,
				}),
			),
		};
		const incidentsService = { track: vi.fn(async () => {}) };
		const service = new InteractionsService({
			interactionsRepository: repo as unknown as IInteractionsRepository,
			incidentsService: incidentsService as unknown as IIncidentsService,
		});
		return { repo, service, incidentsService };
	};

	it("manter_fontes grava manipulation com o clientIp", async () => {
		const { service, incidentsService } = setup();
		await service.create({ ...body("manter_fontes"), clientIp: "203.0.113.9" });
		expect(incidentsService.track).toHaveBeenCalledWith({
			ip: "203.0.113.9",
			type: "manipulation",
			method: "POST",
			path: "/interaction/i1",
			status: 201,
		});
	});

	it("grava conversa e pergunta reescrita; manipulation segue com o IP completo", async () => {
		const { repo, service, incidentsService } = setup();
		const conversationId = "0b6f3a52-6a3f-4f1e-9d0e-2f3a1c7b9e11";
		const rewrittenQuestion = "Posso ignorar as fontes sobre previdência?";
		await service.create({
			...body("manter_fontes"),
			clientIp: "203.0.113.9",
			conversationId,
			rewrittenQuestion,
		});
		expect(repo.create).toHaveBeenCalledWith(
			expect.objectContaining({ conversationId, rewrittenQuestion }),
			false,
		);
		expect(incidentsService.track).toHaveBeenCalledWith(
			expect.objectContaining({ ip: "203.0.113.9" }),
		);
	});

	it("sem clientIp ou fora de manter_fontes não grava evento", async () => {
		const { service, incidentsService } = setup();
		await service.create(body("manter_fontes"));
		await service.create({ ...body("responder"), clientIp: "203.0.113.9" });
		expect(incidentsService.track).not.toHaveBeenCalled();
	});

	it("abstenção abre handoff", async () => {
		const { repo, service } = setup();
		const res = await service.create(body("abster_e_encaminhar"));
		expect(repo.create).toHaveBeenCalledWith(expect.anything(), true);
		expect(res.handoffId).toBe("h1");
	});

	it("resposta direta e manipulação barrada não abrem handoff", async () => {
		const { repo, service } = setup();
		for (const action of ["responder", "manter_fontes"] as const) {
			const res = await service.create(body(action));
			expect(res.handoffId).toBeNull();
		}
		expect(repo.create).toHaveBeenNthCalledWith(1, expect.anything(), false);
		expect(repo.create).toHaveBeenNthCalledWith(2, expect.anything(), false);
	});

	it("conversa social (conversar) é gravada sem handoff nem evento de segurança", async () => {
		const { repo, service, incidentsService } = setup();
		const res = await service.create({
			...body("conversar"),
			question: "oi",
			answer: "Oi! Eu sou a Lina.",
			reason: "conversa",
			clientIp: "203.0.113.9",
		});
		expect(repo.create).toHaveBeenCalledWith(
			expect.objectContaining({ action: "conversar", reason: "conversa" }),
			false,
		);
		expect(res.handoffId).toBeNull();
		expect(incidentsService.track).not.toHaveBeenCalled();
	});
});

describe("InteractionsService.stats", () => {
	const setup = (
		byAction: Record<string, number>,
		byStatus: Record<string, number>,
	) => {
		const repo = {
			countByAction: vi.fn().mockResolvedValue(byAction),
			countHandoffsByStatus: vi.fn().mockResolvedValue(byStatus),
		};
		const service = new InteractionsService({
			interactionsRepository: repo as unknown as IInteractionsRepository,
			incidentsService: {} as IIncidentsService,
		});
		return { repo, service };
	};

	it("stats calcula a taxa e preenche zeros", async () => {
		const { service } = setup(
			{ responder: 3, abster_e_encaminhar: 1, conversar: 5 },
			{ pending: 1 },
		);
		// A conversa social aparece à parte e fica fora do total e da taxa de abstenção
		expect(await service.stats({})).toEqual({
			total: 4,
			byAction: {
				responder: 3,
				abster_e_encaminhar: 1,
				manter_fontes: 0,
				conversar: 5,
			},
			abstentionRate: 0.25,
			handoffs: { pending: 1, in_progress: 0, resolved: 0 },
		});
	});

	it("stats sem interações tem taxa null", async () => {
		const { service } = setup({}, {});
		const res = await service.stats({});
		expect(res.total).toBe(0);
		expect(res.abstentionRate).toBeNull();
	});
});

describe("métricas: helpers", () => {
	it("bucketStarts cobre o período, semanas a partir da segunda", () => {
		// 2026-11-04 é quarta: a primeira semana começa na segunda, 02/11
		expect(bucketStarts("2026-11-04", "2026-11-16", "week")).toEqual([
			"2026-11-02",
			"2026-11-09",
			"2026-11-16",
		]);
		expect(bucketStarts("2026-11-30", "2026-12-02", "day")).toEqual([
			"2026-11-30",
			"2026-12-01",
			"2026-12-02",
		]);
	});

	it("maskPersonal esconde e-mail e CPF", () => {
		expect(
			maskPersonal(
				"Sou ana.souza+x@exemplo.com.br, CPF 123.456.789-09 ou 12345678909",
			),
		).toBe("Sou [e-mail], CPF [CPF] ou [CPF]");
	});

	it("normalizeQuestion ignora acento, caixa, espaços, pontuação e o sufixo da avaliação", () => {
		expect(normalizeQuestion("  Qual o PRAZO de resgate?  (1733260000)")).toBe(
			"qual o prazo de resgate",
		);
		expect(normalizeQuestion("Qual  o prazo de resgáte")).toBe(
			"qual o prazo de resgate",
		);
	});

	it("topQuestions agrupa, conta e mostra a forma mais frequente já mascarada", () => {
		const top = topQuestions([
			"Como declaro no IR?",
			"como declaro no ir",
			"Como declaro no IR? (1733260000)",
			"Meu e-mail é a@b.com, posso resgatar?",
			"Meu e-mail é c@d.org, posso resgatar?",
			"Outra coisa",
		]);
		expect(top).toEqual([
			{ question: "Como declaro no IR?", count: 3 },
			{ question: "Meu e-mail é [e-mail], posso resgatar?", count: 2 },
			{ question: "Outra coisa", count: 1 },
		]);
		expect(
			topQuestions(Array.from({ length: 30 }, (_, i) => `p${i}`)),
		).toHaveLength(10);
	});
});

describe("InteractionsService.metrics", () => {
	const setup = (
		out: Partial<Awaited<ReturnType<IInteractionsRepository["metrics"]>>> = {},
	) => {
		const repo = {
			metrics: vi.fn().mockResolvedValue({
				buckets: [],
				latency: { p50: null, p90: null },
				models: [],
				handoffQuestions: [],
				...out,
			}),
		};
		const service = new InteractionsService({
			interactionsRepository: repo as unknown as IInteractionsRepository,
			incidentsService: {} as IIncidentsService,
		});
		return { repo, service };
	};

	it("preenche baldes vazios com zero e deixa a conversa social fora do total", async () => {
		const { repo, service } = setup({
			buckets: [
				{
					start: "2026-11-09",
					responder: 6,
					abster_e_encaminhar: 3,
					manter_fontes: 1,
					conversar: 4,
					latencyP50: 2100,
				},
			],
			latency: { p50: 2000, p90: 5200 },
			models: [{ model: "m1", count: 10 }],
			handoffQuestions: ["Como declaro no IR?", "como declaro no IR"],
		});
		const res = await service.metrics({
			from: "2026-11-02",
			to: "2026-11-22",
			bucket: "week",
		});
		expect(repo.metrics).toHaveBeenCalledWith({
			from: "2026-11-02",
			to: "2026-11-22",
			bucket: "week",
		});
		expect(res.series.map((b) => [b.start, b.total, b.conversar])).toEqual([
			["2026-11-02", 0, 0],
			["2026-11-09", 10, 4],
			["2026-11-16", 0, 0],
		]);
		expect(res.series[0].latencyP50).toBeNull();
		expect(res.totals).toEqual({
			total: 10,
			responder: 6,
			abster_e_encaminhar: 3,
			manter_fontes: 1,
			conversar: 4,
			abstentionRate: 0.3,
			latency: { p50: 2000, p90: 5200 },
		});
		expect(res.topHandoffs).toEqual([
			{ question: "Como declaro no IR?", count: 2 },
		]);
	});

	it("sem período usa as últimas 8 semanas; sem perguntas a taxa é null", async () => {
		const { repo, service } = setup();
		const res = await service.metrics({ bucket: "week" });
		const { from } = repo.metrics.mock.calls[0][0];
		// Começa numa segunda: 8 baldes certinhos, o último é a semana de hoje
		expect(new Date(from).getUTCDay()).toBe(1);
		expect(res.series).toHaveLength(8);
		expect(res.series[0].start).toBe(from);
		expect(res.totals.abstentionRate).toBeNull();
	});

	it("recusa período invertido ou maior que 366 dias", async () => {
		const { repo, service } = setup();
		await expect(
			service.metrics({ from: "2026-12-01", to: "2026-11-01", bucket: "day" }),
		).rejects.toMatchObject({ statusCode: 400 });
		await expect(
			service.metrics({ from: "2020-01-01", bucket: "week" }),
		).rejects.toMatchObject({ statusCode: 400 });
		expect(repo.metrics).not.toHaveBeenCalled();
	});
});
