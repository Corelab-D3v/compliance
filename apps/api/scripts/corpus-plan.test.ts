import { describe, expect, it } from "vitest";
import { type Doc, planCorpus } from "./corpus-plan.js";

const doc = (filename: string, title: string, version: string, sha = filename + version): Doc => ({
	filename,
	title,
	version,
	sha256: sha,
});

describe("planCorpus", () => {
	it("título igual byte a byte não muda; documento novo só sobe", () => {
		const faq = doc("faq-v1.md", "FAQ", "1.0");
		const novo = doc("glossario-v1.md", "Glossário", "1.0");
		expect(planCorpus([faq, novo], [{ ...faq, id: "f" }])).toEqual([
			{ kind: "upload", doc: novo },
		]);
	});

	it("título com texto novo: desativa todas as ativas dele e sobe em ordem de nome", () => {
		const v1 = { ...doc("regulamento-v1.md", "Reg", "1.0"), id: "a" };
		const v2 = { ...doc("regulamento-v2.md", "Reg", "2.0"), id: "b" };
		const n2 = doc("regulamento-v2.md", "Reg", "2.1");
		const n1 = doc("regulamento-v1.md", "Reg", "1.1");
		expect(planCorpus([n2, n1], [v1, v2])).toEqual([
			{ kind: "deactivate", doc: v1 },
			{ kind: "deactivate", doc: v2 },
			{ kind: "upload", doc: n1 },
			{ kind: "upload", doc: n2 },
		]);
	});
});
