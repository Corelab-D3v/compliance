import type { FastifyBaseLogger } from "fastify";
import { describe, expect, it, vi } from "vitest";
import { assistantClientMemory } from "./client-memory.js";

const logger = { warn: vi.fn() } as unknown as FastifyBaseLogger;
const item = {
	id: "0b6f3a52-6a3f-4f1e-9d0e-2f3a1c7b9e11",
	key: "perfil_investidor",
	text: "conservador",
	createdAt: "2026-12-03T12:00:00.000Z",
	conversationId: null,
};
const client = (res: Response | Error) => {
	const fetchImpl = vi.fn(async () => {
		if (res instanceof Error) throw res;
		return res;
	});
	return {
		fetchImpl,
		memory: assistantClientMemory({
			assistantUrl: "http://assistant:3002",
			internalKey: "k",
			fetchImpl: fetchImpl as unknown as typeof fetch,
			logger,
		}),
	};
};

describe("assistantClientMemory", () => {
	it("lista e apaga pelo uid no caminho, com a chave interna", async () => {
		const { fetchImpl, memory } = client(Response.json({ data: [item] }));
		const [m] = await memory.list("user/1");
		expect(m.id).toBe(item.id);
		const [url, init] = fetchImpl.mock.calls[0] as unknown as [
			URL,
			RequestInit,
		];
		expect(url.toString()).toBe("http://assistant:3002/memory/user%2F1");
		expect(init.headers).toEqual({ "x-internal-key": "k" });

		const del = client(Response.json({ deleted: 1 }));
		expect(await del.memory.deleteOne("user-1", item.id)).toBe(1);
		const [delUrl, delInit] = del.fetchImpl.mock.calls[0] as unknown as [
			URL,
			RequestInit,
		];
		expect(delUrl.pathname).toBe(`/memory/user-1/${item.id}`);
		expect(delInit.method).toBe("DELETE");
	});

	it("erro, fora do ar ou formato errado viram 503", async () => {
		for (const res of [
			new Response("x", { status: 500 }),
			new Error("ECONNREFUSED"),
			Response.json({ nada: true }),
		])
			await expect(
				client(res).memory.deleteAll("user-1"),
			).rejects.toMatchObject({ statusCode: 503 });
	});
});
