import type { Pool, PoolClient } from "pg";
import type { Graph, ItemNode } from "@/infra/graph/build.js";
import type { IGraphRepository } from "@/modules/questions/interfaces/graph.repository.interface.js";

// Nome do grafo vai literal no SQL (o AGE não aceita parâmetro ali): só o formato que graphName gera
const NAME = /^corpus_[0-9a-f]{12}$/;
const checked = (name: string) => {
	if (!NAME.test(name)) throw new Error(`nome de grafo inválido: ${name}`);
	return name;
};

const ITEM = `{id: i.id, documento: i.documento, arquivo: i.arquivo, numero: i.numero, validFrom: i.validFrom, validTo: i.validTo}`;

/** Rótulo de cada nó do grafo, para criar as arestas entre os nós certos. */
const labels = (g: Graph) =>
	new Map<string, string>([
		...g.documentos.map((d) => [d.id, "Documento"] as const),
		...g.versoes.map((v) => [v.id, "Versao"] as const),
		...g.itens.map((i) => [i.id, "Item"] as const),
		...g.conceitos.map((c) => [c.id, "Conceito"] as const),
	]);

/**
 * Grafo no Apache AGE (extensão do PostgreSQL): Cypher dentro de SQL. Cada conexão carrega a
 * extensão e põe `ag_catalog` no search_path (ver container.ts). Valores sempre como parâmetro
 * agtype ($1), nunca no texto do Cypher; o texto da pergunta nunca chega aqui, só ids de conceito
 * da lista fechada, números de item e datas.
 */
export class AgeGraphRepository implements IGraphRepository {
	private pool: Pool;
	private active: string | null = null;
	private extension: Promise<unknown> | null = null;

	constructor({ graphPool }: { graphPool: Pool }) {
		this.pool = graphPool;
	}

	private ensureExtension() {
		this.extension ??= this.pool
			.query("CREATE EXTENSION IF NOT EXISTS age")
			.catch((error) => {
				this.extension = null;
				throw error;
			});
		return this.extension;
	}

	/** Roda um Cypher que devolve uma coluna `r` (mapa ou valor) e já converte de agtype. */
	private async cypher<T>(
		query: string,
		params: Record<string, unknown>,
		graph = this.active,
		db: Pick<PoolClient, "query"> = this.pool,
	): Promise<T[]> {
		if (!graph) return [];
		const { rows } = await db.query(
			`SELECT * FROM ag_catalog.cypher('${checked(graph)}', $$ ${query} $$, $1) AS (r ag_catalog.agtype)`,
			[JSON.stringify(params)],
		);
		return rows.map((row: { r: string }) => JSON.parse(row.r) as T);
	}

	async isReady(name: string) {
		await this.ensureExtension();
		const { rows } = await this.pool.query(
			"SELECT 1 FROM ag_catalog.ag_graph WHERE name = $1",
			[checked(name)],
		);
		return rows.length > 0;
	}

	/** Numa transação: se cair no meio, o grafo não existe (e isReady não o aceita pela metade). */
	async save(name: string, graph: Graph) {
		await this.ensureExtension();
		const client = await this.pool.connect();
		try {
			await client.query("BEGIN");
			await client.query("SELECT ag_catalog.create_graph($1)", [checked(name)]);
			const run = (query: string, params: Record<string, unknown>) =>
				this.cypher(query, params, name, client);
			for (const d of graph.documentos)
				await run("CREATE (:Documento {id: $id, titulo: $titulo}) RETURN 1", d);
			for (const v of graph.versoes)
				await run(
					"CREATE (:Versao {id: $id, documento: $documento, versao: $versao, validFrom: $validFrom, validTo: $validTo}) RETURN 1",
					v,
				);
			for (const i of graph.itens)
				await run(
					"CREATE (:Item {id: $id, documento: $documento, arquivo: $arquivo, numero: $numero, validFrom: $validFrom, validTo: $validTo}) RETURN 1",
					i,
				);
			for (const c of graph.conceitos)
				await run("CREATE (:Conceito {id: $id, peso: $peso}) RETURN 1", c);
			const label = labels(graph);
			for (const e of graph.arestas) {
				const { tipo, de, para, ...props } = e;
				if (!label.has(de) || !label.has(para))
					throw new Error(
						`aresta ${tipo} para nó inexistente: ${de} → ${para}`,
					);
				const set = Object.keys(props)
					.map((k) => `${k}: $${k}`)
					.join(", ");
				await run(
					`MATCH (a:${label.get(de)} {id: $de}), (b:${label.get(para)} {id: $para}) CREATE (a)-[:${tipo}${set && ` {${set}}`}]->(b) RETURN 1`,
					e,
				);
			}
			await client.query("COMMIT");
		} catch (error) {
			await client.query("ROLLBACK").catch(() => {});
			throw error;
		} finally {
			client.release();
		}
	}

	use(name: string) {
		this.active = checked(name);
	}

	async prune(keep: string) {
		const { rows } = await this.pool.query(
			"SELECT name FROM ag_catalog.ag_graph WHERE name LIKE 'corpus\\_%' AND name <> $1",
			[checked(keep)],
		);
		for (const { name } of rows as { name: string }[])
			if (NAME.test(name))
				await this.pool.query("SELECT ag_catalog.drop_graph($1, true)", [name]);
	}

	conceptItems(concepts: string[]) {
		return this.cypher<{
			item: ItemNode;
			conceito: string;
			peso: number;
			titulo: boolean;
		}>(
			`MATCH (i:Item)-[t:TRATA_DE]->(c:Conceito) WHERE c.id IN $conceitos RETURN {item: ${ITEM}, conceito: c.id, peso: c.peso, titulo: t.titulo}`,
			{ conceitos: concepts },
		);
	}

	itemsByNumber(numbers: string[]) {
		return this.cypher<ItemNode>(
			`MATCH (i:Item) WHERE i.numero IN $numeros RETURN ${ITEM}`,
			{ numeros: numbers },
		);
	}

	changedItems(dates: number[]) {
		return this.cypher<ItemNode>(
			`MATCH (v:Versao)-[:CONTEM]->(i:Item)-[:ALTERA]->(:Item) WHERE v.validFrom IN $datas RETURN ${ITEM}`,
			{ datas: dates },
		);
	}

	prevailing(documents: string[]) {
		return this.cypher<ItemNode>(
			`MATCH (a:Documento)-[p:PREVALECE_SOBRE]->(b:Documento), (i:Item) WHERE a.id IN $docs AND b.id IN $docs AND i.id = p.item RETURN ${ITEM}`,
			{ docs: documents },
		);
	}

	async neighbors(ids: string[]) {
		type Row = { de: string; item: ItemNode };
		const [cita, altera] = await Promise.all([
			this.cypher<Row>(
				`MATCH (s:Item)-[:CITA]->(i:Item) WHERE s.id IN $ids RETURN {de: s.id, item: ${ITEM}}`,
				{ ids },
			),
			this.cypher<Row>(
				`MATCH (s:Item)-[:ALTERA]-(i:Item) WHERE s.id IN $ids RETURN {de: s.id, item: ${ITEM}}`,
				{ ids },
			),
		]);
		return [
			...cita.map((r) => ({ ...r, tipo: "CITA" as const })),
			...altera.map((r) => ({ ...r, tipo: "ALTERA" as const })),
		];
	}
}
