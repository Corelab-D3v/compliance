import { drizzle, type NodePgClient } from "drizzle-orm/node-postgres";
import { describe, expect, it } from "vitest";
import type { Db } from "@/infra/db/client.js";
import { MeRepository } from "./me.repository.js";

// Drizzle de verdade sobre um client falso: registra o SQL gerado
const fakeDb = () => {
	const queries: { text: string; values: unknown[] }[] = [];
	const client = {
		query: async (q: { text: string } | string, values: unknown[]) => {
			const text = typeof q === "string" ? q : q.text;
			queries.push({ text, values });
			return { rows: [], fields: [], rowCount: 0 };
		},
	};
	return {
		db: drizzle({ client: client as unknown as NodePgClient }) as unknown as Db,
		queries,
	};
};

describe("MeRepository", () => {
	it("arquivos: só das conversas e encaminhamentos com trocas do uid", async () => {
		const { db, queries } = fakeDb();
		await new MeRepository({ db }).filesOf("user-1");
		const [q] = queries;
		expect(q.text).toMatch(
			/"attachments"\."conversation_id" in \(select distinct/,
		);
		expect(q.text).toMatch(/"attachments"\."handoff_id" in \(select/);
		expect(q.text.match(/"interactions"\."user_id" = \$\d/g)).toHaveLength(2);
		expect(q.values.filter((v) => v === "user-1")).toHaveLength(2);
	});

	it("exportação: as três consultas filtram pelo uid", async () => {
		const { db, queries } = fakeDb();
		await new MeRepository({ db }).exportData("user-1");
		expect(queries).toHaveLength(3);
		for (const q of queries) {
			expect(q.text).toMatch(/"interactions"\."user_id" = \$\d/);
			expect(q.values).toContain("user-1");
		}
	});

	it("exclusão: arquivos pelos ids e interações só do uid, numa transação", async () => {
		const { db, queries } = fakeDb();
		await new MeRepository({ db }).deleteAll("user-1", ["f1"]);
		const texts = queries.map((q) => q.text);
		expect(texts[0]).toMatch(/^begin/i);
		expect(texts.at(-1)).toMatch(/^commit/i);
		const del = queries.filter((q) => /^delete/.test(q.text));
		expect(del[0].text).toMatch(
			/delete from "attachments" where "attachments"\."id" in \(\$1\)/,
		);
		expect(del[1].text).toMatch(
			/delete from "interactions" where "interactions"\."user_id" = \$1/,
		);
		expect(del[1].values).toEqual(["user-1"]);
	});
});
