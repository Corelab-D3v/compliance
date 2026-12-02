import { describe, expect, it } from "vitest";
import { AIBusyError } from "@/infra/ai/nvidia.js";
import { type Checked, type MemberOutcome, vote } from "./vote.js";

const src = (document: string, item: string) => ({
	document,
	version: "1.0",
	item,
	excerpt: "trecho",
});
const ok = (model: string, over: Partial<Checked> = {}): MemberOutcome => ({
	model,
	checked: {
		action: "responder",
		answer: "Pode pedir a partir de 30 dias.",
		sources: [src("regulamento", "7.2")],
		reason: "answered",
		...over,
	},
});

describe("vote", () => {
	it("3 iguais: vence, agreed 3/3", () => {
		const { winner, consensus } = vote([ok("a"), ok("b"), ok("c")]);
		expect(winner?.action).toBe("responder");
		expect(consensus.agreed).toBe(3);
		expect(consensus.total).toBe(3);
	});

	it("2 x 1: vence a maioria, com a resposta mais longa do grupo", () => {
		const { winner, consensus } = vote([
			ok("a", { answer: "30 dias." }),
			ok("b", {
				action: "abster_e_encaminhar",
				sources: [],
				reason: "model_abstained",
			}),
			ok("c", { answer: "Pode pedir a partir de 30 dias corridos." }),
		]);
		expect(winner?.answer).toBe("Pode pedir a partir de 30 dias corridos.");
		expect(consensus).toEqual({
			agreed: 2,
			total: 3,
			members: [
				{
					model: "a",
					action: "responder",
					items: [{ document: "regulamento", item: "7.2" }],
				},
				{ model: "b", action: "abster_e_encaminhar", items: [] },
				{
					model: "c",
					action: "responder",
					items: [{ document: "regulamento", item: "7.2" }],
				},
			],
		});
	});

	it("o texto não conta; a ordem das citações também não", () => {
		const two = [src("regulamento", "7.2"), src("politica", "3")];
		const { winner } = vote([
			ok("a", { answer: "um texto", sources: two }),
			ok("b", { answer: "outro texto", sources: two.toReversed() }),
		]);
		expect(winner).not.toBeNull();
	});

	it("citar outro item é outra resposta: 1 x 1 x 1 sem vencedor", () => {
		const { winner, consensus } = vote([
			ok("a"),
			ok("b", { sources: [src("regulamento", "7.3")] }),
			ok("c", { action: "manter_fontes" }),
		]);
		expect(winner).toBeNull();
		expect(consensus.agreed).toBe(1);
	});

	it("membro reprovado pelas garantias ou com falha não vota", () => {
		const failed: MemberOutcome[] = [
			{ model: "b", rejected: "unknown_citation" },
			{ model: "c", failed: new AIBusyError("429") },
		];
		const { winner, consensus } = vote([ok("a"), ...failed]);
		expect(winner).toBeNull();
		expect(consensus.members.slice(1)).toEqual([
			{ model: "b", action: null, items: [] },
			{ model: "c", action: null, items: [] },
		]);

		// Os dois que votaram concordam: a falha do terceiro não impede
		expect(vote([ok("a"), ok("c"), failed[0]]).winner).not.toBeNull();
	});

	it("empate entre grupos de 2 (4 membros) não tem vencedor", () => {
		const other = { sources: [src("regulamento", "9")] };
		expect(
			vote([ok("a"), ok("b"), ok("c", other), ok("d", other)]).winner,
		).toBeNull();
	});
});
