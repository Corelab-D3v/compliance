import { describe, expect, it, vi } from "vitest";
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
		const service = new InteractionsService({
			interactionsRepository: repo as unknown as IInteractionsRepository,
		});
		return { repo, service };
	};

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
		});
		return { repo, service };
	};

	it("stats calcula a taxa e preenche zeros", async () => {
		const { service } = setup(
			{ responder: 3, abster_e_encaminhar: 1 },
			{ pending: 1 },
		);
		expect(await service.stats({})).toEqual({
			total: 4,
			byAction: { responder: 3, abster_e_encaminhar: 1, manter_fontes: 0 },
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
