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

describe("InteractionsRepository.create", () => {
	const body = {
		question: "Posso aportar?",
		referenceDate: "2026-12-04",
		answer: "Vou encaminhar.",
		sources: [],
		reason: "model_abstained",
		promptVersion: "compliance-v19",
		model: null,
		latencyMs: 10,
		userId: null,
	};

	it("abre o encaminhamento com o motivo do assistente, fora da tabela de interações", async () => {
		const { db, queries } = fakeDb((sql) =>
			// uma linha qualquer: só o SQL do insert importa
			sql.startsWith("insert") ? [Array(40).fill("2026-12-04")] : [],
		);
		await new InteractionsRepository({ db }).create(
			{
				...body,
				action: "abster_e_encaminhar",
				handoffKind: "dossie_completo",
			},
			true,
		);
		const [interaction, handoff] = queries.filter((q) =>
			q.text.startsWith("insert"),
		);
		expect(interaction.text).not.toContain('"kind"');
		expect(interaction.values).not.toContain("dossie_completo");
		expect(handoff.text).toMatch(/insert into "handoffs".*"kind"/);
		expect(handoff.values).toContain("dossie_completo");
	});

	it("sem handoffKind o banco usa o padrão (sem_regra)", async () => {
		const { db, queries } = fakeDb((sql) =>
			// uma linha qualquer: só o SQL do insert importa
			sql.startsWith("insert") ? [Array(40).fill("2026-12-04")] : [],
		);
		await new InteractionsRepository({ db }).create(
			{ ...body, action: "abster_e_encaminhar" },
			true,
		);
		const handoff = queries.filter((q) => q.text.startsWith("insert"))[1];
		// id, interaction_id, status, kind: o kind fica no default da coluna
		expect(handoff.text).toMatch(/values \(default, \$1, default, default,/);
	});
});
