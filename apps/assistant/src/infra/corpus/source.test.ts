import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { silentLog } from "@/testing/fakes.js";
import { OPEN_ENDED } from "./parse.js";
import { loadCorpusSource } from "./source.js";

const fallbackDir = path.resolve("corpus");
const V2 =
	"# Regulamento da Estrutura Horizonte — FICTÍCIO\n\nVersão: 2.0. Vigência no cenário: a partir de 01/10/2026.\n\n## 7.2 Resgate\n30 dias.";
const apiAnswer = (validTo: string | null) =>
	new Response(
		JSON.stringify({
			data: [
				{
					filename: "regulamento-v2.md",
					title: "Regulamento da Estrutura Horizonte — FICTÍCIO",
					version: "2.0",
					validFrom: "2026-10-01",
					validTo,
					text: V2,
				},
			],
		}),
		{ status: 200 },
	);

describe("loadCorpusSource", () => {
	it("usa a vigência da API, não a do texto", async () => {
		const fetchImpl = vi.fn().mockResolvedValue(apiAnswer("2026-11-30"));
		const res = await loadCorpusSource({
			apiUrl: "https://api.test",
			fallbackDir,
			fetchImpl,
			logger: silentLog,
		});
		expect(res.origin).toBe("api");
		expect(fetchImpl.mock.calls[0][0].toString()).toBe(
			"https://api.test/documents/corpus",
		);
		expect(res.chunks).toHaveLength(1);
		expect(res.chunks[0]).toMatchObject({
			validFrom: 20261001,
			validTo: 20261130,
			item: "7.2",
		});
	});

	it("vigência em aberto vira OPEN_ENDED e o hash muda quando a vigência muda", async () => {
		const open = await loadCorpusSource({
			apiUrl: "https://api.test",
			fallbackDir,
			fetchImpl: vi.fn().mockResolvedValue(apiAnswer(null)),
			logger: silentLog,
		});
		const closed = await loadCorpusSource({
			apiUrl: "https://api.test",
			fallbackDir,
			fetchImpl: vi.fn().mockResolvedValue(apiAnswer("2026-11-30")),
			logger: silentLog,
		});
		expect(open.chunks[0].validTo).toBe(OPEN_ENDED);
		expect(open.hash).not.toBe(closed.hash);
	});

	it("API fora do ar, ou sem documentos, cai no repositório", async () => {
		for (const fetchImpl of [
			vi.fn().mockRejectedValue(new Error("down")),
			vi
				.fn()
				.mockResolvedValue(
					new Response(JSON.stringify({ data: [] }), { status: 200 }),
				),
		]) {
			const res = await loadCorpusSource({
				apiUrl: "https://api.test",
				fallbackDir,
				fetchImpl,
				logger: silentLog,
			});
			expect(res.origin).toBe("repo");
			expect(res.chunks.length).toBeGreaterThan(5);
		}
	});

	it("sem API configurada usa o repositório", async () => {
		const res = await loadCorpusSource({ fallbackDir, logger: silentLog });
		expect(res.origin).toBe("repo");
	});
});
