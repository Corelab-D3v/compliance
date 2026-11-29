import { describe, expect, it } from "vitest";
import { historyOf } from "./history.js";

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
