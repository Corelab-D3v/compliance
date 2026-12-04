import { describe, expect, it, vi } from "vitest";
import type { IIncidentsService } from "@/modules/incidents/interfaces/incidents.service.interface.js";
import type { IInteractionsRepository } from "@/modules/interactions/interfaces/interactions.repository.interface.js";
import type { CreateInteractionBody } from "@/modules/interactions/schemas/index.js";
import { InteractionsService } from "./interactions.service.js";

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
