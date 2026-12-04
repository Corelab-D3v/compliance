import { and, gte, lt, type SQL } from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";
import { z } from "zod";

const DAY = 86_400_000;
// shortcut: São Paulo fixo em -03:00 (sem horário de verão desde 2019); usar AT TIME ZONE se voltar
const SP_OFFSET = "-03:00";

/** `from` e `to` das listas: AAAA-MM-DD, inclusivos, dias de São Paulo. */
export const DateRangeShape = {
	from: z.iso.date().optional(),
	to: z.iso.date().optional(),
};

type Range = { from?: string; to?: string };

/** Para `.superRefine` depois do `.extend` (no Zod 4 o extend não aceita objeto já refinado). */
export function checkDateRange({ from, to }: Range, ctx: z.RefinementCtx) {
	if (!from || !to) return;
	if (from > to)
		ctx.addIssue({
			code: "custom",
			message: "from deve ser antes de to",
			path: ["from"],
		});
	else if (Date.parse(to) - Date.parse(from) > 366 * DAY)
		ctx.addIssue({
			code: "custom",
			message: "período de no máximo 366 dias",
			path: ["to"],
		});
}

/** Início do dia `day` em São Paulo, como instante. */
export const startOfDaySP = (day: string) =>
	new Date(`${day}T00:00:00${SP_OFFSET}`);

/** [from 00:00, to+1 00:00) em São Paulo sobre a coluna; undefined sem período. */
export function createdBetween(
	column: PgColumn,
	{ from, to }: Range,
): SQL | undefined {
	return and(
		from ? gte(column, startOfDaySP(from)) : undefined,
		to ? lt(column, new Date(startOfDaySP(to).getTime() + DAY)) : undefined,
	);
}
