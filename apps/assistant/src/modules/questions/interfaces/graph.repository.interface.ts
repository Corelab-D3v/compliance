import type { Graph, ItemNode } from "@/infra/graph/build.js";

/**
 * Grafo do corpus (Apache AGE em produção, memória nos testes, no `npm run eval` e sem
 * GRAPH_DATABASE_URL). Versionado como a coleção do Qdrant: um grafo por hash do corpus.
 * Só consultas fixas: o ranking fica em `services/graph-retrieval.ts`, igual para os dois adaptadores.
 * Todas devolvem itens de qualquer versão; a vigência na data de referência é filtrada no ranking
 * e de novo no banco vetorial.
 */
export interface IGraphRepository {
	isReady(name: string): Promise<boolean>;
	/** Grava o grafo inteiro de uma vez (nunca fica pela metade). */
	save(name: string, graph: Graph): Promise<void>;
	/** Passa a consultar este grafo. */
	use(name: string): void;
	/** Apaga os outros grafos do corpus (chamar depois de `use`). */
	prune(keep: string): Promise<void>;
	/** ITEM -TRATA_DE-> CONCEITO, para estes conceitos. */
	conceptItems(
		concepts: string[],
	): Promise<
		{ item: ItemNode; conceito: string; peso: number; titulo: boolean }[]
	>;
	/** Itens com estes números ("7.2"), de todos os documentos. */
	itemsByNumber(numbers: string[]): Promise<ItemNode[]>;
	/** Itens que ALTERAm a versão anterior, nas versões que começam nestas datas (AAAAMMDD). */
	changedItems(dates: number[]): Promise<ItemNode[]>;
	/** Itens que declaram DOCUMENTO -PREVALECE_SOBRE-> DOCUMENTO entre estes documentos. */
	prevailing(documents: string[]): Promise<ItemNode[]>;
	/** Um salto: ITEM -CITA-> ITEM (saída) e ITEM -ALTERA- ITEM (os dois sentidos). */
	neighbors(
		ids: string[],
	): Promise<{ de: string; tipo: "CITA" | "ALTERA"; item: ItemNode }[]>;
}
