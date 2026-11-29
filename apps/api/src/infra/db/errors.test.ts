import { describe, expect, it } from "vitest";
import { isUniqueViolation } from "./errors.js";

describe("isUniqueViolation", () => {
	it("reconhece o código 23505 do Postgres, inclusive embrulhado pelo Drizzle", () => {
		expect(isUniqueViolation({ code: "23505" })).toBe(true);
		// DrizzleQueryError: o erro do pg fica em `cause`
		expect(
			isUniqueViolation(
				Object.assign(new Error("Failed query"), { cause: { code: "23505" } }),
			),
		).toBe(true);
	});

	it("outros erros não são violação de unicidade", () => {
		expect(isUniqueViolation(new Error("x"))).toBe(false);
		expect(isUniqueViolation({ cause: { code: "23503" } })).toBe(false);
		expect(isUniqueViolation(null)).toBe(false);
	});
});
