import {
	conceptsIn,
	type DocumentNames,
	documentNames,
	namesIn,
	tokens,
} from "./vocabulary.js";

/** O que a pergunta menciona e o grafo sabe procurar. Só valores das listas fechadas e números. */
export type Mentions = {
	concepts: string[];
	/** Chaves de documento ("regulamento", "pergunta frequente"). */
	documents: string[];
	/** "item 7.2", com o documento quando a pergunta diz qual. */
	items: { numero: string; documento?: string }[];
	/** Datas escritas (AAAAMMDD): apontam a versão que começou nelas. Nunca trocam a data de referência. */
	dates: number[];
};

const DATE = /\b(\d{2})\/(\d{2})\/(\d{4})\b/g;

/** Pergunta → menções, sem LLM. `documentKeys`: os documentos do corpus (os títulos também valem como nome). */
export function extractMentions(
	question: string,
	documentKeys: Iterable<string> = [],
	names: DocumentNames = documentNames(documentKeys),
): Mentions {
	const words = tokens(question);
	const named = namesIn(words, names);
	const items = words.flatMap((w, i) => {
		const numero = words[i + 1];
		if (w !== "item" || !/^\d+(\.\d+)+$/.test(numero ?? "")) return [];
		const doc = named.find((n) => n.start === i + 3 || n.end === i - 1);
		return [{ numero, ...(doc && { documento: doc.key }) }];
	});
	return {
		concepts: conceptsIn(words),
		documents: [...new Set(named.map((n) => n.key))],
		items,
		dates: [...question.matchAll(DATE)].map(([, d, m, y]) =>
			Number(`${y}${m}${d}`),
		),
	};
}

export const isEmpty = (m: Mentions) =>
	m.concepts.length + m.documents.length + m.items.length + m.dates.length ===
	0;
