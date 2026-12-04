import { describe, expect, it } from "vitest";
import { findPersonalData } from "./personal-data.js";

describe("findPersonalData", () => {
	it("acha CPF, e-mail, telefone e nome depois de cliente/Sr./Sra.", () => {
		const found = findPersonalData(
			"O cliente João da Silva perguntou",
			"CPF 123.456.789-09, escreva para ana.souza@exemplo.com ou (11) 98765-4321. A Sra. Maria respondeu.",
		);
		expect(found).toEqual([
			{ kind: "cpf", match: "123.456.789-09" },
			{ kind: "e-mail", match: "ana.souza@exemplo.com" },
			{ kind: "telefone", match: "(11) 98765-4321" },
			{ kind: "nome", match: "cliente João da Silva" },
			{ kind: "nome", match: "Sra. Maria" },
		]);
	});

	it("texto de regra comum não dispara (itens, datas, valores, D+2)", () => {
		expect(
			findPersonalData(
				"Qual o prazo de liquidação?",
				"D+2 a partir de 01/10/2026, item 7.2 do regulamento, aporte mínimo de R$ 1.970,00. O cliente pode resgatar.",
			),
		).toEqual([]);
	});
});
