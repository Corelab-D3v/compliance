import { drizzle, type NodePgClient } from "drizzle-orm/node-postgres";
import { describe, expect, it } from "vitest";
import type { Db } from "@/infra/db/client.js";
import { HandoffsRepository } from "./handoffs.repository.js";

// Drizzle de verdade sobre um client falso: registra o SQL gerado
const fakeDb = () => {
	const queries: { text: string; values: unknown[] }[] = [];
	const client = {
		query: async (q: { text: string }, values: unknown[]) => {
			queries.push({ text: q.text, values });
			return { rows: [["h1"]], fields: [] };
		},
	};
	return {
		db: drizzle({ client: client as unknown as NodePgClient }) as unknown as Db,
		queries,
	};
};

describe("HandoffsRepository.update", () => {
	it("resolver grava o uid do admin em resolved_by; outro status limpa", async () => {
		const { db, queries } = fakeDb();
		const repo = new HandoffsRepository({ db });
		await repo.update(
			"h1",
			{ status: "resolved", resolution: "ok" },
			"admin-1",
		);
		await repo.update("h1", { status: "in_progress" }, "admin-1");
		const [resolved, reopened] = queries;
		expect(resolved.text).toMatch(/"resolved_by" = \$\d/);
		expect(resolved.values).toContain("admin-1");
		expect(reopened.text).toMatch(/"resolved_by" = \$\d/);
		expect(reopened.values).not.toContain("admin-1");
	});
});

describe("HandoffsRepository decisão e motivo", () => {
	it("resolver grava a decisão junto com o autor; reabrir limpa", async () => {
		const { db, queries } = fakeDb();
		const repo = new HandoffsRepository({ db });
		await repo.update(
			"h1",
			{ status: "resolved", resolution: "ok", decision: "aprovado" },
			"admin-1",
		);
		await repo.update("h1", { status: "pending" }, "admin-1");
		const [resolved, reopened] = queries;
		expect(resolved.text).toMatch(/"decision" = \$\d/);
		expect(resolved.values).toEqual(
			expect.arrayContaining(["aprovado", "admin-1"]),
		);
		expect(reopened.text).toMatch(/"decision" = \$\d/);
		expect(reopened.values).not.toContain("aprovado");
	});

	it("filtra por kind na lista, e a contagem por motivo ignora esse filtro", async () => {
		const queries: { text: string; values: unknown[] }[] = [];
		const client = {
			query: async (q: { text: string }, values: unknown[]) => {
				queries.push({ text: q.text, values });
				// lista vazia, total 0, uma contagem por motivo
				const rows = q.text.includes("group by")
					? [["dossie_completo", 2]]
					: q.text.includes("count(")
						? [[0]]
						: [];
				return { rows, fields: [] };
			},
		};
		const db = drizzle({
			client: client as unknown as NodePgClient,
		}) as unknown as Db;
		const res = await new HandoffsRepository({ db }).findAll({
			page: 1,
			limit: 20,
			status: "pending",
			kind: "dossie_completo",
		});
		const [list, total, kinds] = queries;
		expect(list.values).toContain("dossie_completo");
		expect(total.values).toContain("dossie_completo");
		expect(kinds.text).toMatch(/group by "handoffs"\."kind"/);
		expect(kinds.values).not.toContain("dossie_completo");
		expect(kinds.values).toContain("pending");
		expect(res.byKind).toEqual({
			dossie_completo: 2,
			divergencia: 0,
			alerta_arquivo: 0,
			depende_documento: 0,
			sem_regra: 0,
		});
	});
});
