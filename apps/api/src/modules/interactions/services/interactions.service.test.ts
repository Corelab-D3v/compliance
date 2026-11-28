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
