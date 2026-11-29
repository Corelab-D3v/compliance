import type { SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";
import type { Db } from "@/infra/db/client.js";
import type { NewIncident } from "@/infra/db/schema/index.js";
import { IncidentsRepository } from "./incidents.repository.js";

// Fake do db: registra a ordem das chamadas na transação; `existing` é o que a busca do incidente recente devolve
const fakeDb = (existing: unknown[]) => {
	const calls: { op: string; query?: { sql: string; params: unknown[] } }[] =
		[];
	const chain = (op: string, result: unknown[]) => {
		calls.push({ op });
		const c: Record<string, unknown> = {};
		for (const m of ["from", "where", "orderBy", "values"]) c[m] = () => c;
		c.limit = c.returning = () => Promise.resolve(result);
		return c;
	};
	const tx = {
		execute: async (query: SQL) => {
			calls.push({ op: "execute", query: new PgDialect().sqlToQuery(query) });
			return [];
		},
		select: () => chain("select", existing),
		insert: () => chain("insert", [{ id: "novo" }]),
	};
	const db = {
		transaction: (fn: (t: typeof tx) => Promise<unknown>) => fn(tx),
	};
	return { db: db as unknown as Db, calls };
};

const row = { rule: "varredura", ip: "203.0.113.9" } as NewIncident;
const since = new Date("2026-11-29T11:50:00Z");

describe("IncidentsRepository.createIfNoRecent", () => {
	it("trava regra+IP com lock consultivo antes de ler e depois insere", async () => {
		const { db, calls } = fakeDb([]);
		const created = await new IncidentsRepository({ db }).createIfNoRecent(
			row,
			since,
		);
		expect(calls.map((c) => c.op)).toEqual(["execute", "select", "insert"]);
		expect(calls[0].query?.sql).toMatch(/pg_advisory_xact_lock\(hashtext\(/);
		expect(calls[0].query?.params).toEqual(["varredura:203.0.113.9"]);
		expect(created).toEqual({ id: "novo" });
	});

	it("com incidente recente devolve null e não insere", async () => {
		const { db, calls } = fakeDb([{ id: "antigo" }]);
		expect(
			await new IncidentsRepository({ db }).createIfNoRecent(row, since),
		).toBeNull();
		expect(calls.map((c) => c.op)).toEqual(["execute", "select"]);
	});
});
