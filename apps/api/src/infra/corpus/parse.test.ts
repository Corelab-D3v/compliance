import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { intToIso, isoToInt, parseDocument } from "./parse.js";

const ASSISTANT = path.resolve(__dirname, "../../../../assistant");
const KIT = path.join(ASSISTANT, "corpus");

describe("parseDocument (API)", () => {
	it("paridade com o parser do assistente no corpus do kit", async () => {
		// Caminho calculado: o tsc da API não deve compilar arquivos de outro app
		const assistant = await import(
			path.join(ASSISTANT, "src/infra/corpus/parse.ts")
		);
		const files = (await readdir(KIT)).filter((f) => f.endsWith(".md"));
		expect(files.length).toBeGreaterThan(0);
		for (const f of files) {
			const text = await readFile(path.join(KIT, f), "utf8");
			expect(parseDocument(f, text)).toEqual(assistant.parseDocument(f, text));
		}
	});

	it("intToIso desfaz isoToInt", () => {
		expect(intToIso(isoToInt("2026-11-30"))).toBe("2026-11-30");
	});
});
