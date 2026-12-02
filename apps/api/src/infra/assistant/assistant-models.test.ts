import type { FastifyBaseLogger } from "fastify";
import { describe, expect, it, vi } from "vitest";
import { assistantModels, type ModelCatalog } from "./assistant-models.js";

const logger = { warn: vi.fn() } as unknown as FastifyBaseLogger;
const KEY = "k".repeat(32);
const catalog: ModelCatalog = {
	options: [{ id: "nvidia:a", label: "A", available: true }],
	defaults: {
		ensemble: false,
		graphRag: true,
		model: "nvidia:a",
		members: ["nvidia:a", "gemini:b@0"],
	},
};
const json = (body: unknown) => new Response(JSON.stringify(body));

function client(fetchImpl: (url: URL, init: RequestInit) => Promise<Response>) {
	let now = 0;
	const f = vi.fn(fetchImpl);
	const c = assistantModels({
		assistantUrl: "http://assistant",
		internalKey: KEY,
		fetchImpl: f as unknown as typeof fetch,
		now: () => now,
		logger,
	});
	return { c, f, advance: (ms: number) => (now += ms) };
}

describe("assistantModels", () => {
	it("GET /models com a chave interna, em cache por 5 minutos", async () => {
		const { c, f, advance } = client(async () =>
			json({ ...catalog, active: {} }),
		);
		expect(await c.catalog()).toEqual(catalog);
		await c.catalog();
		expect(f).toHaveBeenCalledTimes(1);
		const [url, init] = f.mock.calls[0];
		expect(url.toString()).toBe("http://assistant/models");
		expect(init.headers).toEqual({ "x-internal-key": KEY });
		advance(5 * 60_000);
		await c.catalog();
		expect(f).toHaveBeenCalledTimes(2);
	});

	it("assistente fora: null (ou a última lista boa) e nova tentativa em 30 s", async () => {
		let up = false;
		const { c, f, advance } = client(async () => {
			if (!up) throw new Error("ECONNREFUSED");
			return json(catalog);
		});
		expect(await c.catalog()).toBeNull();
		await c.catalog();
		expect(f).toHaveBeenCalledTimes(1);
		advance(30_000);
		up = true;
		expect(await c.catalog()).toEqual(catalog);
		advance(5 * 60_000);
		up = false;
		expect(await c.catalog()).toEqual(catalog); // última boa
		advance(30_000);
		await c.catalog();
		expect(f).toHaveBeenCalledTimes(4);
	});

	it("padrão com ENSEMBLE_MEMBERS de 1 ou 4 membros não derruba a lista", async () => {
		const { c } = client(async () =>
			json({ ...catalog, defaults: { ...catalog.defaults, members: ["a"] } }),
		);
		expect((await c.catalog())?.options).toEqual(catalog.options);
	});

	it("resposta fora do formato conta como falha", async () => {
		const { c } = client(async () => json({ options: "x" }));
		expect(await c.catalog()).toBeNull();
	});

	it("notify: POST /settings/refresh com a chave; erro não lança", async () => {
		const { c, f } = client(async () => new Response(null, { status: 500 }));
		await expect(c.notify()).resolves.toBeUndefined();
		const [url, init] = f.mock.calls[0];
		expect(url.toString()).toBe("http://assistant/settings/refresh");
		expect(init).toMatchObject({
			method: "POST",
			headers: { "x-internal-key": KEY },
		});
		const down = client(async () => {
			throw new Error("timeout");
		});
		await expect(down.c.notify()).resolves.toBeUndefined();
	});
});
