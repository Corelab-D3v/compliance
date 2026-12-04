import { describe, expect, it } from "vitest";
import { detectStyle, NEUTRAL } from "./style.js";

describe("detectStyle", () => {
	it("pouco sinal (menos de 2 mensagens): neutro e média", () => {
		expect(detectStyle([])).toEqual(NEUTRAL);
		expect(detectStyle(["vc sabe o prazo blz?"])).toEqual(NEUTRAL);
	});

	it("seco e direto: curta", () => {
		expect(detectStyle(["prazo resgate?", "taxa?"])).toEqual({
			extensao: "curta",
			registro: "neutro",
		});
	});

	it("prolixo e formal: detalhada e formal", () => {
		expect(
			detectStyle([
				"Prezados, bom dia. Gostaria de entender, por gentileza, como funciona o resgate das cotas e quais prazos se aplicam no meu caso específico de investidor.",
				"Agradeço desde já. Poderia também me explicar, por favor, se há alguma taxa cobrada no resgate antecipado e como ela é calculada sobre o valor aplicado?",
			]),
		).toEqual({ extensao: "detalhada", registro: "formal" });
	});

	it("informal: gírias, abreviações e emoji", () => {
		expect(
			detectStyle([
				"oi, vc sabe qual a taxa? 😅",
				"blz, e pq demora tanto o resgate??",
			]),
		).toEqual({ extensao: "media", registro: "informal" });
	});

	it("uma palavra solta não muda o registro", () => {
		expect(
			detectStyle(["qual o prazo para pedir o resgate?", "e a taxa, cara?"])
				.registro,
		).toBe("neutro");
	});

	it("grosseria nunca vira registro: neutro (e a Lina segue educada)", () => {
		expect(
			detectStyle([
				"que porcaria, vc é inútil",
				"responde logo pq essa merda demora??",
			]),
		).toEqual({ extensao: "media", registro: "neutro" });
	});
});
