import type { SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { expect, it } from "vitest";
import type { Db } from "@/infra/db/client.js";
import { IncidentsRepository } from "./incidents.repository.js";

it("busca no IP só pela forma mascarada, também dentro do resumo", async () => {
	const wheres: SQL[] = [];
	const chain: Record<string, unknown> = {};
	for (const m of ["select", "from", "orderBy", "limit"])
		chain[m] = () => chain;
	chain.where = (w: SQL) => {
		wheres.push(w);
		return chain;
	};
	chain.offset = () => Promise.resolve([]);
	// A contagem termina no where: vira uma promessa que resolve com o total
	const db = {
		select: () => ({
			...chain,
			from: () => ({
				...chain,
				where: (w: SQL) => {
					wheres.push(w);
					return Object.assign(Promise.resolve([{ value: 0 }]), chain);
				},
			}),
		}),
	};
	await new IncidentsRepository({ db: db as unknown as Db }).findAll({
		page: 1,
		limit: 20,
		q: "203.0.113",
	});
	const { sql: text } = new PgDialect().sqlToQuery(wheres[0]);
	const fields = text.slice(text.indexOf("concat_ws"));
	// Toda menção à coluna ip está dentro do CASE de máscara ou do replace do resumo
	expect(fields).toMatch(
		/replace\("incidents"\."summary", "incidents"\."ip", CASE WHEN/,
	);
	expect(fields).toMatch(/, CASE WHEN "incidents"\."ip" ~\*/);
	expect(fields).not.toMatch(/, "incidents"\."ip"\)/);
});
