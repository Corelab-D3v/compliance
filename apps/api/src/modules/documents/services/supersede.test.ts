import { describe, expect, it } from "vitest";
import { supersede } from "./supersede.js";

describe("supersede", () => {
	it("versão nova encerra a anterior de mesmo título no dia anterior", () => {
		expect(
			supersede({ validFrom: "2026-10-01", validTo: null }, "2026-12-01"),
		).toEqual({ previousValidTo: "2026-11-30" });
	});

	it("anterior que já termina antes da nova fica como está", () => {
		expect(
			supersede(
				{ validFrom: "2026-01-01", validTo: "2026-09-30" },
				"2026-12-01",
			),
		).toEqual({ previousValidTo: "2026-09-30" });
	});

	it("nova com início igual ou anterior ao da vigente é conflito", () => {
		expect(
			supersede({ validFrom: "2026-10-01", validTo: null }, "2026-10-01"),
		).toEqual({ conflict: true });
		expect(
			supersede({ validFrom: "2026-10-01", validTo: null }, "2026-09-01"),
		).toEqual({ conflict: true });
	});

	it("sem anterior não há o que encerrar", () => {
		expect(supersede(null, "2026-12-01")).toEqual({ previousValidTo: null });
	});
});
