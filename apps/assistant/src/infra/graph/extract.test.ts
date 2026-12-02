import { describe, expect, it } from "vitest";
import questions from "../../../eval/perguntas.json" with { type: "json" };
import { extractMentions, isEmpty } from "./extract.js";
import { tokens } from "./vocabulary.js";

const DOCS = [
	"regulamento",
	"pergunta frequente",
	"tabela de taxa",
	"politica de documento de teste",
];
const ask = (id: string) =>
	extractMentions(
		(questions.find((q) => q.id === id) as { pergunta: string }).pergunta,
		DOCS,
	);

describe("tokens", () => {
	it("minúsculas, sem acento, no singular; número de item inteiro", () => {
		expect(tokens("Comunicações e TAXAS do item 7.2")).toEqual([
			"comunicacao",
			"e",
			"taxa",
			"do",
			"item",
			"7.2",
		]);
	});
});

describe("extractMentions (perguntas do gabarito)", () => {
	it("Q01: resgate e prazo", () => {
		expect(ask("Q01").concepts).toEqual(
			expect.arrayContaining(["resgate", "prazo"]),
		);
	});

	it("N03: custo de resgate vira taxa + resgate", () => {
		expect(ask("N03").concepts).toEqual(
			expect.arrayContaining(["taxa", "resgate"]),
		);
	});

	it("Q08: imposto de renda", () => {
		expect(ask("Q08").concepts).toContain("imposto");
	});

	it("N01: valor mínimo para aplicar é aporte", () => {
		expect(ask("N01").concepts).toContain("aporte");
	});

	it("Q03: documento antigo é mudança de versão", () => {
		expect(ask("Q03").concepts).toEqual(
			expect.arrayContaining(["versao", "prazo"]),
		);
	});

	it("documentos citados pelo nome ou apelido (FAQ, política KYC)", () => {
		expect(
			extractMentions("A FAQ diz uma coisa e o regulamento outra", DOCS)
				.documents,
		).toEqual(["regulamento", "pergunta frequente"]);
		expect(
			extractMentions("O que pede a política KYC?", DOCS).documents,
		).toEqual(["politica de documento de teste"]);
	});

	it("Q12 (idade mínima, sem regra na base): nada para o grafo procurar", () => {
		expect(isEmpty(ask("Q12"))).toBe(true);
	});

	it("item pelo número, com o documento quando dito; valor em dólar não é item", () => {
		expect(
			extractMentions("O que diz o item 7.2 do regulamento?", DOCS).items,
		).toEqual([{ numero: "7.2", documento: "regulamento" }]);
		expect(extractMentions("E o item 3.1?", DOCS).items).toEqual([
			{ numero: "3.1" },
		]);
		expect(ask("Q05").items).toEqual([]);
	});

	it("datas escritas viram AAAAMMDD", () => {
		expect(extractMentions("O que mudou em 01/10/2026?", DOCS).dates).toEqual([
			20261001,
		]);
	});
});
