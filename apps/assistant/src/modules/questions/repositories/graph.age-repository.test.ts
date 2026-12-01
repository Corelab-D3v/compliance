import path from "node:path";
import type { Pool } from "pg";
import { describe, expect, it } from "vitest";
import { loadCorpus } from "@/infra/corpus/parse.js";
import { buildGraph, graphName } from "@/infra/graph/build.js";
import { AgeGraphRepository } from "./graph.age-repository.js";

// Sem Postgres: um pg falso grava o SQL e devolve linhas como o AGE devolve (agtype em texto)
const fakePool = (
	answer: (sql: string, params: unknown[]) => unknown[] = () => [],
	{ failOn }: { failOn?: RegExp } = {},
) => {
	const log: { sql: string; params: unknown[] }[] = [];
	const query = async (sql: string, params: unknown[] = []) => {
		log.push({ sql, params });
		if (failOn?.test(sql)) throw new Error("falhou");
		return { rows: answer(sql, params) };
	};
	const pool = {
		query,
		connect: async () => ({ query, release() {} }),
	} as unknown as Pool;
	return { pool, log };
};

const NAME = graphName("hash");

describe("AgeGraphRepository", () => {
	it("grava o grafo numa transação, com os valores como parâmetro agtype", async () => {
		const { chunks } = await loadCorpus(path.resolve("corpus"));
		const graph = buildGraph(chunks);
		const { pool, log } = fakePool();
		await new AgeGraphRepository({ graphPool: pool }).save(NAME, graph);

		const sqls = log.map((l) => l.sql);
		expect(sqls[0]).toBe("CREATE EXTENSION IF NOT EXISTS age");
		expect(sqls[1]).toBe("BEGIN");
		expect(log[2]).toEqual({
			sql: "SELECT ag_catalog.create_graph($1)",
			params: [NAME],
		});
		expect(sqls.at(-1)).toBe("COMMIT");
		const creates = log.filter((l) => l.sql.includes("CREATE (:"));
		expect(creates).toHaveLength(
			graph.documentos.length +
				graph.versoes.length +
				graph.itens.length +
				graph.conceitos.length,
		);
		const edge = log.find((l) => l.sql.includes("[:PREVALECE_SOBRE"));
		expect(edge?.sql).toContain(
			"MATCH (a:Documento {id: $de}), (b:Documento {id: $para}) CREATE (a)-[:PREVALECE_SOBRE {item: $item}]->(b)",
		);
		// Texto do corpus nunca entra no Cypher: só nos parâmetros
		for (const l of log.filter((l) => l.sql.includes("cypher(")))
			expect(l.sql).not.toMatch(/regulamento|resgate|FICTÍCIO/);
	});

	it("se cair no meio, desfaz (nada de grafo pela metade)", async () => {
		const { chunks } = await loadCorpus(path.resolve("corpus"));
		const { pool, log } = fakePool(undefined, { failOn: /:Conceito/ });
		await expect(
			new AgeGraphRepository({ graphPool: pool }).save(
				NAME,
				buildGraph(chunks),
			),
		).rejects.toThrow();
		expect(log.at(-1)?.sql).toBe("ROLLBACK");
		expect(log.map((l) => l.sql)).not.toContain("COMMIT");
	});

	it("consulta o grafo ativo e converte agtype; sem grafo ativo não consulta", async () => {
		const item = {
			id: "x",
			documento: "regulamento",
			arquivo: "regulamento-v2.md",
			numero: "7.2",
			validFrom: 20261001,
			validTo: 99991231,
		};
		const { pool, log } = fakePool(() => [
			{
				r: JSON.stringify({
					item,
					conceito: "resgate",
					peso: 1.5,
					titulo: true,
				}),
			},
		]);
		const repo = new AgeGraphRepository({ graphPool: pool });
		expect(await repo.conceptItems(["resgate"])).toEqual([]);
		expect(log).toHaveLength(0);

		repo.use(NAME);
		expect(await repo.conceptItems(["resgate"])).toEqual([
			{ item, conceito: "resgate", peso: 1.5, titulo: true },
		]);
		expect(log[0].sql).toContain(`ag_catalog.cypher('${NAME}', $$`);
		expect(log[0].sql).toContain("WHERE c.id IN $conceitos");
		expect(log[0].params).toEqual([JSON.stringify({ conceitos: ["resgate"] })]);
	});

	it("neighbors junta CITA (saída) e ALTERA (dois sentidos)", async () => {
		const { pool, log } = fakePool((sql) => [
			{
				r: JSON.stringify({
					de: "a",
					item: { id: sql.includes("CITA") ? "c" : "b" },
				}),
			},
		]);
		const repo = new AgeGraphRepository({ graphPool: pool });
		repo.use(NAME);
		const rows = await repo.neighbors(["a"]);
		expect(rows.map((r) => [r.tipo, r.item.id])).toEqual([
			["CITA", "c"],
			["ALTERA", "b"],
		]);
		expect(log.map((l) => l.sql).join()).toContain(
			"(s:Item)-[:ALTERA]-(i:Item)",
		);
	});

	it("recusa nome de grafo fora do formato (vai literal no SQL)", () => {
		const repo = new AgeGraphRepository({ graphPool: fakePool().pool });
		expect(() => repo.use("corpus_x'); DROP TABLE t; --")).toThrow();
	});

	it("prune apaga só os outros grafos do corpus", async () => {
		const other = graphName("outro");
		const { pool, log } = fakePool((sql) =>
			sql.includes("ag_graph") ? [{ name: other }] : [],
		);
		await new AgeGraphRepository({ graphPool: pool }).prune(NAME);
		expect(log.at(-1)).toEqual({
			sql: "SELECT ag_catalog.drop_graph($1, true)",
			params: [other],
		});
	});
});
