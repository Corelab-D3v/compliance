import { drizzle, type NodePgClient } from "drizzle-orm/node-postgres";
import { describe, expect, it } from "vitest";
import type { Db } from "@/infra/db/client.js";
import { InteractionsRepository } from "./interactions.repository.js";

// Drizzle de verdade sobre um client falso: registra o SQL gerado e devolve as linhas pedidas
const fakeDb = (rowsFor: (sql: string) => unknown[][] = () => []) => {
	const queries: { text: string; values: unknown[] }[] = [];
	const client = {
		query: async (q: { text: string }, values: unknown[]) => {
			queries.push({ text: q.text, values });
			return { rows: rowsFor(q.text), fields: [] };
		},
	};
	return {
		db: drizzle({ client: client as unknown as NodePgClient }) as unknown as Db,
		queries,
	};
};

describe("InteractionsRepository.metrics", () => {
	it("agrupa por semana em horário de São Paulo, separa a conversa social dos percentis e lê só encaminhadas para o ranking", async () => {
		const { db, queries } = fakeDb((sql) =>
			sql.includes("percentile_cont(0.9)") ? [[1500, 4000]] : [],
		);
		const res = await new InteractionsRepository({ db }).metrics({
			from: "2026-11-02",
			to: "2026-11-08",
			bucket: "week",
		});
		expect(res.latency).toEqual({ p50: 1500, p90: 4000 });
		expect(queries).toHaveLength(4);
		const [series, overall, models, questions] = queries;

		expect(series.text).toMatch(
			/date_trunc\('week', \("interactions"\."created_at" - interval '3 hours'\)\)/,
		);
		expect(series.text).toMatch(/group by 1/);
		expect(series.text).toMatch(
			/percentile_cont\(0\.5\) within group \(order by "latency_ms"\) filter \(where "interactions"\."action" <> 'conversar'\)/,
		);
		// Meia-noite de São Paulo = 03:00 UTC; `to` inclusivo
		expect(series.values).toEqual([
			"2026-11-02T03:00:00.000Z",
			"2026-11-09T03:00:00.000Z",
		]);
		expect(overall.text).toMatch(/percentile_cont\(0\.9\)/);
		expect(models.text).toMatch(/"action" <> \$3/);
		expect(models.values[2]).toBe("conversar");
		expect(questions.text).toMatch(/"action" = \$3/);
		expect(questions.values).toContain("abster_e_encaminhar");
		expect(questions.text).toMatch(
			/order by "interactions"\."created_at" desc limit \$4/,
		);
	});
});
