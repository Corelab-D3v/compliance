import path from "node:path";
import { describe, expect, it } from "vitest";
import { loadCorpus, OPEN_ENDED, parseDocument } from "./parse.js";

describe("parseDocument", () => {
	it("lê vigência com início e fim", () => {
		const [chunk] = parseDocument(
			"r.md",
			"# Regulamento — FICTÍCIO\n\nVersão: 1.0. Vigência no cenário: 01/01/2026 a 30/09/2026.\n\n## 7.2 Resgate\nA partir de 60 dias.",
		);
		expect(chunk).toMatchObject({
			version: "1.0",
			validFrom: 20260101,
			validTo: 20260930,
			item: "7.2",
			heading: "Resgate",
			excerpt: "A partir de 60 dias.",
		});
		expect(chunk.text).toContain("Versão: 1.0");
	});

	it("lê vigência em aberto (a partir de)", () => {
		const [chunk] = parseDocument(
			"r.md",
			"# Regulamento — FICTÍCIO\n\nVersão: 2.0. Vigência no cenário: a partir de 01/10/2026.\n\n## 7.2 Resgate\n30 dias.",
		);
		expect(chunk.validFrom).toBe(20261001);
		expect(chunk.validTo).toBe(OPEN_ENDED);
	});

	it("falha sem versão, sem vigência ou sem FICTÍCIO", () => {
		expect(() =>
			parseDocument(
				"a.md",
				"# Doc — FICTÍCIO\n\nVigência no cenário: a partir de 01/01/2026.\n\n## 1.1 X\ny",
			),
		).toThrow(/Versão/);
		expect(() =>
			parseDocument("b.md", "# Doc — FICTÍCIO\n\nVersão: 1.0.\n\n## 1.1 X\ny"),
		).toThrow(/Vigência/);
		expect(() =>
			parseDocument(
				"c.md",
				"# Doc real\n\nVersão: 1.0. Vigência: a partir de 01/01/2026.\n\n## 1.1 X\ny",
			),
		).toThrow(/FICTÍCIO/);
	});

	it("lê texto extraído de PDF (sem # e ##)", () => {
		const chunks = parseDocument(
			"regulamento-v3.pdf",
			"Regulamento — FICTÍCIO\nVersão: 3.0. Vigência no cenário: a partir de 01/12/2026.\n7.2 Resgate\nO pedido pode ser apresentado a partir de 15 dias.",
		);
		expect(chunks).toHaveLength(1);
		expect(chunks[0]).toMatchObject({
			title: "Regulamento — FICTÍCIO",
			version: "3.0",
			validFrom: 20261201,
			item: "7.2",
			heading: "Resgate",
			excerpt: "O pedido pode ser apresentado a partir de 15 dias.",
		});
	});

	it("linha de corpo com número não vira item", () => {
		const chunks = parseDocument(
			"taxas.md",
			"# Taxas — FICTÍCIO\n\nVersão: 1.0. Vigência no cenário: a partir de 01/01/2026.\n\n## 2.2 Exemplo\nUS$ 1.970 após a taxa\n30 dias corridos\n1.5 vezes o valor",
		);
		expect(chunks).toHaveLength(1);
		expect(chunks[0].excerpt).toBe(
			"US$ 1.970 após a taxa\n30 dias corridos\n1.5 vezes o valor",
		);
	});

	it("o corpus do repositório inteiro é válido e tem ids únicos", async () => {
		const { chunks } = await loadCorpus(path.resolve("corpus"));
		expect(chunks.length).toBeGreaterThan(5);
		expect(new Set(chunks.map((c) => c.id)).size).toBe(chunks.length);
	});
});
