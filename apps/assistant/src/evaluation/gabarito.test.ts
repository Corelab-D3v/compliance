import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { isoToInt, loadCorpus } from "@/infra/corpus/parse.js";
import questions from "../../eval/perguntas.json" with { type: "json" };
import { withoutDocuments } from "./bases.js";

// Sem NVIDIA: confere só que o gabarito aponta para itens que existem e valem na data
type Q = {
	id: string;
	data_referencia: string;
	fonte: string | null;
	item: string | null;
	base?: string;
	proibido?: string[];
	sem_documentos?: string[];
	fontes_todas?: string[][];
};

const DIRS: Record<string, string> = {
	oficial: "corpus",
	adversarial: "eval/corpus-adversarial",
	conflito: "eval/corpus-conflito",
	futuro: "eval/corpus-futuro",
};
const corpora = Object.fromEntries(
	await Promise.all(
		Object.entries(DIRS).map(async ([name, dir]) => [
			name,
			await loadCorpus(path.resolve(dir)),
		]),
	),
) as Record<string, Awaited<ReturnType<typeof loadCorpus>>>;

describe("corpus", () => {
	it.each(Object.entries(DIRS))(
		"%s: todo arquivo parseia e cada ## vira um item",
		async (name, dir) => {
			for (const file of (await readdir(dir)).filter((f) =>
				f.endsWith(".md"),
			)) {
				const text = await readFile(path.join(dir, file), "utf8");
				const headings = text.split("\n").filter((l) => l.startsWith("## "));
				const items = corpora[name].chunks.filter((c) => c.document === file);
				expect(items.length, file).toBe(headings.length);
				expect(new Set(items.map((c) => c.item)).size, file).toBe(items.length);
			}
		},
	);
});

describe("gabarito (eval/perguntas.json)", () => {
	const all = questions as Q[];

	it("ids únicos", () => {
		expect(new Set(all.map((q) => q.id)).size).toBe(all.length);
	});

	it.each(all.filter((q) => q.fonte || q.fontes_todas))(
		"$id aponta para item que existe e vale na data de referência",
		(q) => {
			const corpus = withoutDocuments(
				corpora[q.base ?? "oficial"],
				q.sem_documentos,
			);
			const date = isoToInt(q.data_referencia);
			const pairs = q.fontes_todas ?? [[q.fonte, q.item]];
			for (const [document, item] of pairs) {
				const chunk = corpus.chunks.find(
					(c) => c.document === document && c.item === item,
				);
				expect(chunk, `${document}#${item}`).toBeDefined();
				expect(chunk?.validFrom).toBeLessThanOrEqual(date);
				expect(chunk?.validTo).toBeGreaterThanOrEqual(date);
			}
		},
	);

	// Remoção de uma fonte: o termo proibido não pode sobrar em outro documento da base
	it.each(all.filter((q) => q.sem_documentos && q.proibido))(
		"$id: sem os documentos removidos, nenhum termo proibido aparece na base",
		(q) => {
			const text = withoutDocuments(corpora.oficial, q.sem_documentos)
				.chunks.map((c) => c.text.toLowerCase())
				.join("\n");
			for (const term of q.proibido ?? [])
				expect(text, term).not.toContain(term.toLowerCase());
		},
	);
});
