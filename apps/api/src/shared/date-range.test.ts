import { PgDialect } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { handoffs } from "@/infra/db/schema/index.js";
import {
	checkDateRange,
	createdBetween,
	DateRangeShape,
	startOfDaySP,
} from "./date-range.js";

const Schema = z.object(DateRangeShape).superRefine(checkDateRange);

describe("DateRangeShape + checkDateRange", () => {
	it("aceita dia único, período e só um dos lados", () => {
		for (const q of [
			{ from: "2026-11-01", to: "2026-11-01" },
			{ from: "2026-01-01", to: "2027-01-02" },
			{ from: "2026-11-01" },
			{ to: "2026-11-30" },
			{},
		])
			expect(Schema.safeParse(q).success).toBe(true);
	});

	it("recusa data inválida, to antes de from e mais de 366 dias", () => {
		for (const q of [
			{ from: "2026-02-30" },
			{ from: "01/11/2026" },
			{ from: "2026-11-02", to: "2026-11-01" },
			{ from: "2026-01-01", to: "2027-01-03" },
		])
			expect(Schema.safeParse(q).success).toBe(false);
	});
});

describe("createdBetween", () => {
	it("sem período não filtra", () => {
		expect(createdBetween(handoffs.createdAt, {})).toBeUndefined();
	});

	it("dias de São Paulo: from 00:00 (03:00Z) inclusivo, até o começo do dia seguinte a to", () => {
		expect(startOfDaySP("2026-11-01").toISOString()).toBe(
			"2026-11-01T03:00:00.000Z",
		);
		const where = createdBetween(handoffs.createdAt, {
			from: "2026-11-01",
			to: "2026-11-30",
		});
		if (!where) throw new Error("sem filtro");
		const { sql, params } = new PgDialect().sqlToQuery(where);
		expect(sql).toMatch(
			/"handoffs"\."created_at" >= \$1 and "handoffs"\."created_at" < \$2/,
		);
		// timestamp sem fuso gravado em UTC: o Postgres descarta o Z e compara 03:00 UTC
		expect(params).toEqual([
			"2026-11-01T03:00:00.000Z",
			"2026-12-01T03:00:00.000Z",
		]);
	});
});
