import { describe, expect, it } from "vitest";
import { AIBusyError } from "@/infra/ai/nvidia.js";
import { type Checked, compatible, type MemberOutcome, vote } from "./vote.js";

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

	// Caso real (eval de 2026-12, Q01): os três concordam na regra e citam conjuntos diferentes
	const reg72 = {
		document: "regulamento-v2.md",
		version: "2.1",
		item: "7.2",
		excerpt: "30 dias",
	};
	const termo14 = {
		document: "termo-riscos-v1.md",
		version: "1.0",
		item: "1.4",
		excerpt: "t",
	};
	const faq42 = {
		document: "faq-v1.md",
		version: "1.0",
		item: "4.2",
		excerpt: "f",
	};
	const items = (c: Checked | null) =>
		c?.sources.map((s) => `${s.document}#${s.item}`);

	it("caso real da Q01: citações de apoio a mais ou a menos não impedem a maioria", () => {
		const { winner, consensus } = vote([
			ok("nemotron", { sources: [reg72, termo14, faq42] }),
			ok("gemini", { answer: "Pode, com 30 dias.", sources: [reg72, termo14] }),
			ok("nemotron@0.7", { sources: [reg72, termo14, faq42] }),
		]);
		expect(consensus.agreed).toBe(3);
		// O membro com mais citações em comum; a FAQ 4.2 fica porque outro membro também a cita
		expect(items(winner)).toEqual([
			"regulamento-v2.md#7.2",
			"termo-riscos-v1.md#1.4",
			"faq-v1.md#4.2",
		]);
	});

	it("a vencedora só cita itens que outro membro do grupo também cita", () => {
		const extra = src("politica", "9.9");
		const { winner } = vote([
			ok("a", {
				answer: "resposta bem mais longa e completa",
				sources: [reg72, termo14, extra],
			}),
			ok("b", { sources: [reg72, termo14] }),
			ok("c", {
				action: "abster_e_encaminhar",
				sources: [],
				reason: "model_abstained",
			}),
		]);
		expect(winner?.answer).toBe("resposta bem mais longa e completa");
		expect(items(winner)).toEqual([
			"regulamento-v2.md#7.2",
			"termo-riscos-v1.md#1.4",
		]);
	});

	it("conflito real: 30 dias pela v2 contra 60 dias pela v1 não se juntam (itens diferentes)", () => {
		const reg72v1 = {
			document: "regulamento-v1.md",
			version: "1.1",
			item: "7.2",
			excerpt: "60 dias",
		};
		// Mesmo nome de documento, versão diferente: também é outro item
		const sameNameV1 = { ...reg72, version: "1.1" };
		const { winner, consensus } = vote([
			ok("a", { answer: "30 dias.", sources: [reg72] }),
			ok("b", { answer: "60 dias.", sources: [reg72v1] }),
			ok("c", { answer: "60 dias.", sources: [sameNameV1] }),
		]);
		expect(winner).toBeNull();
		expect(consensus.agreed).toBe(1);
	});

	it("grupo exige concordância dois a dois: A~B e B~C com A e C em conflito não formam maioria", () => {
		const reg72v1 = {
			document: "regulamento-v1.md",
			version: "1.1",
			item: "7.2",
			excerpt: "60 dias",
		};
		const { winner, consensus } = vote([
			ok("a", { answer: "30 dias.", sources: [reg72, termo14] }),
			ok("b", { answer: "Há prazo.", sources: [termo14] }),
			ok("c", { answer: "60 dias.", sources: [reg72v1, termo14] }),
		]);
		// {a,b} e {b,c} empatam: sem vencedor, encaminha
		expect(consensus.agreed).toBe(2);
		expect(winner).toBeNull();
	});

	it("abstenção contra resposta nunca concorda; abstenções concordam mesmo citando diferente", () => {
		const abstain = (sources: Checked["sources"]): Partial<Checked> => ({
			action: "abster_e_encaminhar",
			sources,
			reason: "model_abstained",
		});
		expect(
			vote([ok("a"), ok("b", abstain([reg72])), ok("c", { sources: [faq42] })])
				.winner,
		).toBeNull();

		const { winner } = vote([
			ok("a", abstain([reg72, faq42])),
			ok("b", abstain([])),
			ok("c", { sources: [faq42] }),
		]);
		// Abstenção vencedora mantém as citações como vieram (o membro com mais em comum)
		expect(winner?.action).toBe("abster_e_encaminhar");
		expect(items(winner)).toEqual(["regulamento-v2.md#7.2", "faq-v1.md#4.2"]);
	});

	it("compatible: metade do conjunto menor em comum", () => {
		const r = (sources: Checked["sources"]) =>
			({
				action: "responder",
				answer: "x",
				sources,
				reason: "answered",
			}) as Checked;
		const [p, q, w, z] = ["1", "2", "3", "4"].map((i) => src("d", i));
		expect(compatible(r([p, q]), r([p, q, w, z]))).toBe(true);
		expect(compatible(r([p, w]), r([p, q]))).toBe(true);
		expect(compatible(r([p, q, w]), r([p, z, src("d", "5")]))).toBe(false);
		expect(compatible(r([p]), r([q]))).toBe(false);
		// Mesmo item em outra versão do documento separa, mesmo com um item de apoio igual
		const v1 = { ...reg72, document: "regulamento-v1.md", version: "1.1" };
		expect(compatible(r([reg72, termo14]), r([v1, termo14]))).toBe(false);
		expect(
			compatible(
				r([reg72, termo14]),
				r([{ ...reg72, version: "1.1" }, termo14]),
			),
		).toBe(false);
	});
});
