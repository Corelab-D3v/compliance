import { describe, expect, it } from "vitest";
import { RULES } from "./rules.js";

describe("RULES", () => {
	it("limiares exatos por tipo de evento (1 minuto, por IP)", () => {
		expect(
			Object.fromEntries(
				Object.entries(RULES).map(([type, r]) => [type, [r.rule, r.threshold]]),
			),
		).toEqual({
			not_found: ["varredura", 20],
			bad_key: ["forca_bruta", 5],
			rate_limited: ["abuso", 10],
			manipulation: ["ataque_assistente", 3],
			upload_rejected: ["upload_suspeito", 3],
		});
	});

	it("texto padrão cita IP, contagem e onde olhar", () => {
		const text = RULES.not_found.fallback({
			ip: "203.0.113.9",
			count: 25,
			id: "abc",
		});
		expect(text.summary).toContain("203.0.113.9");
		expect(text.summary).toContain("25");
		expect(text.whereToLook).toContain("GET /incidents/abc");
		expect(text.immediateAction).not.toBe("");
	});
});
