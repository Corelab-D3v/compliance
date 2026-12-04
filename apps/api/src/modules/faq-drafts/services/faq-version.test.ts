import { describe, expect, it } from "vitest";
import { buildFaqVersion, nextVersion, toHeading } from "./faq-version.js";

const FAQ = {
	filename: "faq-v1.md",
	version: "1.1",
	text: `# Perguntas frequentes da Estrutura Horizonte — FICTÍCIO

Versão: 1.1. Vigência no cenário: a partir de 01/10/2026.

## 4.8 Posso resgatar só uma parte das cotas?

Sim, conforme o item 7.1 do regulamento.

## 4.9 Como sei se uma mensagem veio mesmo da equipe?

Use só os canais listados na política de comunicações.
`,
};

describe("buildFaqVersion", () => {
	it("versão seguinte valendo hoje, itens depois do último (4.9 → 4.10, 4.11)", () => {
		const out = buildFaqVersion(
			FAQ,
			[
				{
					question: "qual o prazo de liquidação?",
					answer: "D+2, pela prática da equipe.",
				},
				{
					question: "Posso transferir cotas?",
					answer: "Não.\n\n\n\nSó resgate.",
				},
			],
			"2026-12-04",
		);
		expect(out.version).toBe("1.2");
		expect(out.filename).toBe("faq-v1.2.md");
		expect(out.items).toEqual(["4.10", "4.11"]);
		expect(out.text).toContain(
			"Versão: 1.2. Vigência no cenário: a partir de 04/12/2026.",
		);
		expect(out.text).toContain("## 4.9 Como sei");
		expect(out.text).toContain(
			"## 4.10 Qual o prazo de liquidação?\n\nD+2, pela prática da equipe.",
		);
		expect(out.text).toContain(
			"## 4.11 Posso transferir cotas?\n\nNão.\n\nSó resgate.\n",
		);
	});

	it("resposta com linha que parece item quebra a numeração: recusa", () => {
		expect(() =>
			buildFaqVersion(
				FAQ,
				[{ question: "Pergunta?", answer: "Veja:\n## 5.1 Outra coisa\ntexto" }],
				"2026-12-04",
			),
		).toThrow(/numeração/);
	});

	it("pergunta sem letra nenhuma não vira item: recusa", () => {
		expect(() =>
			buildFaqVersion(
				FAQ,
				[{ question: "123 ???", answer: "ok" }],
				"2026-12-04",
			),
		).toThrow(/numeração/);
	});

	it("FAQ sem linha Versão: recusa em vez de publicar com a versão velha", () => {
		expect(() =>
			buildFaqVersion(
				{ ...FAQ, text: FAQ.text.replace("Versão: 1.1.", "Versão 1.1.") },
				[{ question: "Pergunta?", answer: "ok" }],
				"2026-12-04",
			),
		).toThrow();
	});
});

describe("helpers", () => {
	it("nextVersion e toHeading", () => {
		expect(nextVersion("1.1")).toBe("1.2");
		expect(nextVersion("2")).toBe("2.1");
		expect(nextVersion("1.9")).toBe("1.10");
		expect(toHeading("  ¿posso\nresgatar?  ")).toBe("Posso resgatar?");
	});
});
