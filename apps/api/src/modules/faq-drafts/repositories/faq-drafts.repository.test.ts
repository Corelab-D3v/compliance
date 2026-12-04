import { drizzle, type NodePgClient } from "drizzle-orm/node-postgres";
import { describe, expect, it } from "vitest";
import type { Db } from "@/infra/db/client.js";
import { FaqDraftsRepository } from "./faq-drafts.repository.js";

// Drizzle de verdade sobre um client falso: registra o SQL gerado
const fakeDb = () => {
	const queries: { text: string; values: unknown[] }[] = [];
	const client = {
		query: async (q: { text: string }, values: unknown[]) => {
			queries.push({ text: q.text, values });
			return { rows: [], fields: [] };
		},
	};
	return {
		db: drizzle({ client: client as unknown as NodePgClient }) as unknown as Db,
		queries,
	};
};

describe("FaqDraftsRepository.update", () => {
	it("só mexe em rascunho e grava quem mexeu", async () => {
		const { db, queries } = fakeDb();
		const row = await new FaqDraftsRepository({ db }).update(
			"d1",
			{ status: "descartado" },
			"admin-1",
		);
		expect(row).toBeNull();
		const [update] = queries;
		expect(update.text).toMatch(/where .*"status" = \$\d+/i);
		expect(update.values).toEqual(
			expect.arrayContaining(["descartado", "admin-1", "d1", "rascunho"]),
		);
	});
});
