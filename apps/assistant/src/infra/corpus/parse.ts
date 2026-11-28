import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";

/** Um item numerado ("## 7.2 Resgate") de um documento, a unidade de busca e de citação. */
export type Chunk = {
	id: string;
	document: string;
	title: string;
	version: string;
	/** Vigência como inteiro AAAAMMDD, para o filtro por faixa no Qdrant. */
	validFrom: number;
	validTo: number;
	item: string;
	heading: string;
	/** Só o corpo do item: é o trecho mostrado como citação. */
	excerpt: string;
	/** Cabeçalho do documento + item: é o texto indexado e mostrado ao modelo. */
	text: string;
};

export const OPEN_ENDED = 99991231;

const toInt = (ddmmyyyy: string) => {
	const [d, m, y] = ddmmyyyy.split("/");
	return Number(`${y}${m}${d}`);
};

// Qdrant aceita UUID como id: derivamos um estável do conteúdo, então reingerir não duplica
const stableUuid = (seed: string) => {
	const h = createHash("sha256").update(seed).digest("hex");
	return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20, 32)}`;
};

/**
 * Lê um documento do cenário. O desafio exige título, versão, vigência, itens numerados
 * e a marca FICTÍCIO; se faltar algum, falha em vez de indexar algo sem data.
 */
export function parseDocument(document: string, text: string): Chunk[] {
	const lines = text.split("\n");
	// Item: "## 7.2 Resgate" (Markdown) ou "7.2 Resgate" (texto de PDF). O título do item começa
	// com maiúscula, para "1.970 após a taxa" no corpo não virar item.
	const ITEM = /^(?:##\s*)?(\d+(?:\.\d+)+)\s+(\p{Lu}.*)$/u;
	const starts = lines.flatMap((line, i) =>
		ITEM.test(line.trim()) ? [i] : [],
	);
	const head = lines.slice(0, starts[0] ?? lines.length).join("\n");

	const title = head
		.split("\n")
		.find((l) => l.trim())
		?.replace(/^#\s*/, "")
		.trim();
	if (!title) throw new Error(`${document}: sem título`);
	if (!title.includes("FICTÍCIO"))
		throw new Error(`${document}: título sem a marca FICTÍCIO`);

	const version = head.match(/Versão:\s*([\d.]+)/)?.[1]?.replace(/\.$/, "");
	if (!version) throw new Error(`${document}: sem "Versão:"`);

	const range = head.match(
		/Vigência[^:]*:\s*(?:a partir de (\d{2}\/\d{2}\/\d{4})|(\d{2}\/\d{2}\/\d{4}) a (\d{2}\/\d{2}\/\d{4}))/,
	);
	if (!range) throw new Error(`${document}: sem "Vigência"`);
	const validFrom = toInt(range[1] ?? range[2]);
	const validTo = range[3] ? toInt(range[3]) : OPEN_ENDED;

	const header = head.trim();
	const chunks = starts.map((start, k) => {
		const [, item, rawHeading] = lines[start]
			.trim()
			.match(ITEM) as RegExpMatchArray;
		const heading = rawHeading.trim();
		const excerpt = lines
			.slice(start + 1, starts[k + 1] ?? lines.length)
			.join("\n")
			.trim();
		return {
			id: stableUuid(`${document}|${version}|${item}|${excerpt}`),
			document,
			title,
			version,
			validFrom,
			validTo,
			item,
			heading,
			excerpt,
			// O cabeçalho vai em cada trecho: "qual versão vale hoje?" precisa citar a vigência
			text: `${header}\n\n${item} ${heading}\n${excerpt}`,
		};
	});
	if (chunks.length === 0) throw new Error(`${document}: sem itens numerados`);
	return chunks;
}

/** Lê todos os .md de uma pasta (só o corpus: gabarito e README ficam fora do índice). */
export async function loadCorpus(dir: string) {
	const files = (await readdir(dir)).filter((f) => f.endsWith(".md")).sort();
	const hash = createHash("sha256");
	const chunks: Chunk[] = [];
	for (const file of files) {
		const markdown = await readFile(path.join(dir, file), "utf8");
		hash.update(file).update(markdown);
		chunks.push(...parseDocument(file, markdown));
	}
	return { chunks, hash: hash.digest("hex") };
}

/** Data de hoje em São Paulo, AAAA-MM-DD. */
export const todayInSaoPaulo = () =>
	new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(
		new Date(),
	);

export const isoToInt = (iso: string) => Number(iso.replaceAll("-", ""));
