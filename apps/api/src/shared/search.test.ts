import { sql } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";
import { matchTerms, SearchQuerySchema } from "./search.js";

const render = (q: string) => {
	const where = matchTerms(q, [sql`"a"`, sql`"b"`]);
	if (!where) throw new Error("sem filtro");
	return new PgDialect().sqlToQuery(where);
};

describe("SearchQuerySchema", () => {
	it("aceita 2 a 100 caracteres, já sem os espaços em volta", () => {
		expect(SearchQuerySchema.parse("  ab  ")).toBe("ab");
		expect(SearchQuerySchema.safeParse(" a ").success).toBe(false);
		expect(SearchQuerySchema.safeParse("a".repeat(101)).success).toBe(false);
		expect(SearchQuerySchema.parse(undefined)).toBeUndefined();
	});
});

describe("matchTerms", () => {
	it("sem q não filtra", () => {
		expect(matchTerms(undefined, [sql`"a"`])).toBeUndefined();
	});

	it("cada termo, dobrado (sem acento, minúsculo), em algum dos campos", () => {
		const { sql: text, params } = render("Ação  RESGATE");
		expect(params.filter((p) => String(p).startsWith("%"))).toEqual([
			"%acao%",
			"%resgate%",
		]);
		expect(text).toMatch(/lower\(translate\(concat_ws\(' ', "a", "b"\)/);
		expect(text.match(/LIKE \$\d+ ESCAPE/g)).toHaveLength(2);
	});

	it("% e _ do texto não viram curinga", () => {
		const { params } = render("forca_bruta 10%");
		expect(params).toContain("%forca\\_bruta%");
		expect(params).toContain("%10\\%%");
	});
});
