import { parseDocument } from "@/infra/corpus/parse.js";

export type FaqSource = { filename: string; version: string; text: string };
export type NewItem = { question: string; answer: string };

const toBr = (iso: string) => iso.split("-").reverse().join("/");

/** "1.1" → "1.2"; "1" → "1.1". */
export const nextVersion = (version: string) => {
	const [major, minor = "0"] = version.split(".");
	return `${major}.${Number(minor) + 1}`;
};

/** O parser só reconhece item com título de uma linha começando por maiúscula. */
export const toHeading = (question: string) => {
	const line = question
		.replace(/\s+/g, " ")
		.trim()
		.replace(/^[^\p{L}]+/u, "");
	return line.charAt(0).toLocaleUpperCase("pt-BR") + line.slice(1);
};

/**
 * Nova versão do FAQ: mesmo texto, cabeçalho com a versão seguinte valendo a partir de `today`
 * (AAAA-MM-DD) e os itens novos numerados depois do último (4.9 → 4.10, 4.11…).
 * Falha se o resultado não ler com o mesmo parser do upload (pergunta ou resposta que quebra a numeração).
 */
export function buildFaqVersion(
	faq: FaqSource,
	items: NewItem[],
	today: string,
) {
	const current = parseDocument(faq.filename, faq.text);
	const last = current.at(-1)?.item;
	if (!last) throw new Error("o FAQ atual não tem itens numerados");
	const parts = last.split(".");
	const base = Number(parts.pop());
	const numbered = items.map((it, i) => ({
		item: [...parts, base + i + 1].join("."),
		heading: toHeading(it.question),
		answer: it.answer.trim().replace(/\n{3,}/g, "\n\n"),
	}));
	const version = nextVersion(faq.version);
	const text = `${faq.text
		.replace(/(Versão:\s*)\d+(?:\.\d+)*/, `$1${version}`)
		.replace(
			/(Vigência[^:\n]*:\s*)(?:a partir de \d{2}\/\d{2}\/\d{4}|\d{2}\/\d{2}\/\d{4} a \d{2}\/\d{2}\/\d{4})/,
			`$1a partir de ${toBr(today)}`,
		)
		.trimEnd()}\n${numbered
		.map((n) => `\n## ${n.item} ${n.heading}\n\n${n.answer}\n`)
		.join("")}`;
	const filename = `faq-v${version}.md`;
	const parsed = parseDocument(filename, text);
	if (parsed[0]?.version !== version)
		throw new Error("não achei a linha “Versão:” no cabeçalho do FAQ atual");
	if (parsed.length !== current.length + items.length)
		throw new Error(
			"um rascunho quebra a numeração do FAQ (a pergunta precisa começar com letra e a resposta não pode ter linha que pareça item, como “## 5.1 …”)",
		);
	return { version, filename, text, items: numbered.map((n) => n.item) };
}
