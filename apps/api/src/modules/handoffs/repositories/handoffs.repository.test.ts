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
