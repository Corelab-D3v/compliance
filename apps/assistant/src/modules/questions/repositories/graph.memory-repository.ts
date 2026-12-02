import type { Graph, ItemNode } from "@/infra/graph/build.js";
import type { IGraphRepository } from "@/modules/questions/interfaces/graph.repository.interface.js";

/**
 * As mesmas consultas do AGE sobre o grafo em memória: testes, `npm run eval` e o assistente sem
 * GRAPH_DATABASE_URL. shortcut: varre as arestas a cada consulta, serve para um corpus pequeno.
 */
export class MemoryGraphRepository implements IGraphRepository {
	private store = new Map<string, Graph>();
	private active: string | null = null;

	private get graph(): Graph {
		return (
			this.store.get(this.active ?? "") ?? {
				documentos: [],
				versoes: [],
				itens: [],
				conceitos: [],
				arestas: [],
			}
		);
	}

	private item(id: string) {
		return this.graph.itens.find((i) => i.id === id);
	}

	async isReady(name: string) {
		return this.store.has(name);
	}

	async save(name: string, graph: Graph) {
		this.store.set(name, graph);
	}

	use(name: string) {
		this.active = name;
	}

	async prune(keep: string) {
		for (const name of this.store.keys())
			if (name !== keep) this.store.delete(name);
	}

	async conceptItems(concepts: string[]) {
		const peso = new Map(this.graph.conceitos.map((c) => [c.id, c.peso]));
		return this.graph.arestas.flatMap((e) => {
			const item = e.tipo === "TRATA_DE" && this.item(e.de);
			return item && e.tipo === "TRATA_DE" && concepts.includes(e.para)
				? [
						{
							item,
							conceito: e.para,
							peso: peso.get(e.para) ?? 0,
							titulo: e.titulo,
						},
					]
				: [];
		});
	}

	async itemsByNumber(numbers: string[]) {
		return this.graph.itens.filter((i) => numbers.includes(i.numero));
	}

	async changedItems(dates: number[]) {
		const versions = new Set(
			this.graph.versoes
				.filter((v) => dates.includes(v.validFrom))
				.map((v) => v.id),
		);
		const changed = new Set(
			this.graph.arestas.filter((e) => e.tipo === "ALTERA").map((e) => e.de),
		);
		return this.graph.itens.filter(
			(i) => versions.has(i.arquivo) && changed.has(i.id),
		);
	}

	async prevailing(documents: string[]) {
		return this.graph.arestas.flatMap((e) => {
			const item =
				e.tipo === "PREVALECE_SOBRE" &&
				documents.includes(e.de) &&
				documents.includes(e.para) &&
				this.item(e.item);
			return item ? [item] : [];
		});
	}

	async neighbors(ids: string[]) {
		const rows: { de: string; tipo: "CITA" | "ALTERA"; item: ItemNode }[] = [];
		for (const e of this.graph.arestas) {
			if (e.tipo !== "CITA" && e.tipo !== "ALTERA") continue;
			const to = ids.includes(e.de) && this.item(e.para);
			if (to) rows.push({ de: e.de, tipo: e.tipo, item: to });
			const back =
				e.tipo === "ALTERA" && ids.includes(e.para) && this.item(e.de);
			if (back) rows.push({ de: e.para, tipo: e.tipo, item: back });
		}
		return rows;
	}
}
