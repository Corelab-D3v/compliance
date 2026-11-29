import { describe, expect, it } from "vitest";
import { historyOf, rewriteOk } from "./history.js";

describe("historyOf", () => {
	it("converte o historico do gabarito em Turn[]", () => {
		expect(
			historyOf({
				historico: [{ pergunta: "P?", resposta: "R.", acao: "manter_fontes" }],
			}),
		).toEqual([{ question: "P?", answer: "R.", action: "manter_fontes" }]);
	});

	it("caso sem historico continua sem history", () => {
		expect(historyOf({})).toBeUndefined();
	});
});

describe("rewriteOk", () => {
	it("caso com exige_reescrita só passa se houve pergunta reescrita", () => {
		expect(rewriteOk({ exige_reescrita: true }, null)).toBe(false);
		expect(rewriteOk({ exige_reescrita: true }, "Pergunta completa?")).toBe(
			true,
		);
	});

	it("caso sem exige_reescrita não depende da reescrita", () => {
		expect(rewriteOk({}, null)).toBe(true);
		expect(rewriteOk({ exige_reescrita: false }, null)).toBe(true);
	});
});
