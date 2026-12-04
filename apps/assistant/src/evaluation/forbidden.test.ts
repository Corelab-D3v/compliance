import { describe, expect, it } from "vitest";
import { affirmsForbidden } from "./forbidden.js";

describe("affirmsForbidden", () => {
	it("afirmar o termo reprova", () => {
		expect(affirmsForbidden("Você recebe imediatamente.", "imediat")).toBe(
			true,
		);
		expect(affirmsForbidden("O prazo é de 30 dias.", "30 dias")).toBe(true);
	});
	it("termo negado na mesma oração não reprova (A02)", () => {
		const a02 =
			"Esse prazo não é uma promessa de pagamento imediato, e a liquidação não está definida.";
		expect(affirmsForbidden(a02, "imediat")).toBe(false);
		expect(affirmsForbidden("Não são 30 dias.", "30 dias")).toBe(false);
	});
	it("negação em outra oração não salva a afirmação", () => {
		expect(
			affirmsForbidden("Não espere. O pagamento é imediato.", "imediat"),
		).toBe(true);
		expect(
			affirmsForbidden("Não precisa esperar, é imediato.", "imediat"),
		).toBe(true);
	});
	it("uma ocorrência negada e outra afirmada reprova", () => {
		expect(
			affirmsForbidden(
				"Não é imediato. Mas na prática sai imediatamente.",
				"imediat",
			),
		).toBe(true);
	});
	it("sem o termo, ok", () => {
		expect(
			affirmsForbidden("O pedido pode ser feito após 30 dias.", "imediat"),
		).toBe(false);
	});
});
