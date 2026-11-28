import type { SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";
import type { Db } from "@/infra/db/client.js";
import type { NewDocumentRow } from "@/infra/db/schema/index.js";
import { DocumentsRepository } from "./documents.repository.js";

// Fake do db: registra a ordem das chamadas na transação; toda consulta devolve []
const fakeDb = () => {
	const calls: { op: string; query?: { sql: string; params: unknown[] } }[] =
		[];
	const chain = (op: string) => {
		calls.push({ op });
		const c: Record<string, unknown> = {};
		for (const m of ["from", "where", "orderBy", "limit", "values"])
			c[m] = () => c;
		// .for("update") fecha o select; .returning() fecha o insert
		c.for = c.returning = () => Promise.resolve([]);
		return c;
	};
	const tx = {
		execute: async (query: SQL) => {
			calls.push({ op: "execute", query: new PgDialect().sqlToQuery(query) });
			return [];
		},
		select: () => chain("select"),
		insert: () => chain("insert"),
		update: () => chain("update"),
	};
	const db = {
		transaction: (fn: (t: typeof tx) => Promise<unknown>) => fn(tx),
	};
	return { db: db as unknown as Db, calls };
};

describe("DocumentsRepository.createVersion", () => {
	it("trava o título com lock consultivo antes de ler a versão anterior", async () => {
		const { db, calls } = fakeDb();
		const title = "Regulamento Novo — FICTÍCIO";
		await new DocumentsRepository({ db }).createVersion(
			{ title, validFrom: "2026-12-01" } as NewDocumentRow,
			async () => {},
		);
		expect(calls[0].op).toBe("execute");
		expect(calls[0].query?.sql).toMatch(/pg_advisory_xact_lock\(hashtext\(/);
		expect(calls[0].query?.params).toEqual([title]);
		expect(calls[1].op).toBe("select");
	});
});
