import { describe, expect, it, vi } from "vitest";
import { silentLog } from "@/testing/fakes.js";
import { apiConversationContext } from "./conversation-context.js";

const ID = "4b1c2d3e-5f60-4a7b-8c9d-0e1f2a3b4c5d";
const turns = [
	{ question: "P1", answer: "R1", action: "responder" },
	{ question: "P2", answer: "R2", action: "manter_fontes" },
];
const ctx = (fetchImpl: typeof fetch, timeoutMs?: number) =>
	apiConversationContext({
		apiUrl: "https://api.test",
		internalKey: "k".repeat(32),
		timeoutMs,
		fetchImpl,
		logger: silentLog,
	});

describe("apiConversationContext", () => {
	it("busca as trocas do IP de quem pergunta com a chave interna", async () => {
		const fetchImpl = vi
			.fn()
			.mockResolvedValue(Response.json({ turns }, { status: 200 }));
		expect(await ctx(fetchImpl).recent(ID, "2001:db8::1")).toEqual(turns);
		const [url, init] = fetchImpl.mock.calls[0];
		expect(url).toBe(
			`https://api.test/conversations/${ID}/context?clientIp=2001%3Adb8%3A%3A1`,
		);
		expect(init.headers["x-internal-key"]).toBe("k".repeat(32));
	});

	it("sem IP de quem pergunta → [] sem chamar a API", async () => {
		const fetchImpl = vi.fn();
		expect(await ctx(fetchImpl).recent(ID, undefined)).toEqual([]);
		expect(fetchImpl).not.toHaveBeenCalled();
	});

	it("API fora, erro ou formato inesperado → [] sem lançar", async () => {
		for (const fetchImpl of [
			vi.fn().mockRejectedValue(new Error("down")),
			vi.fn().mockResolvedValue(new Response("x", { status: 500 })),
			vi.fn().mockResolvedValue(Response.json({ turns: [{ question: 1 }] })),
			vi.fn().mockResolvedValue(new Response("não é json")),
		]) {
			await expect(ctx(fetchImpl).recent(ID, "200.1.2.3")).resolves.toEqual([]);
			expect(fetchImpl).toHaveBeenCalledOnce();
		}
	});

	it("timeout → [] sem segurar a resposta", async () => {
		const fetchImpl = vi.fn(
			(_url: unknown, init?: RequestInit) =>
				new Promise<Response>((_resolve, reject) =>
					init?.signal?.addEventListener("abort", () =>
						reject(new Error("aborted")),
					),
				),
		);
		const started = Date.now();
		expect(
			await ctx(fetchImpl as typeof fetch, 50).recent(ID, "200.1.2.3"),
		).toEqual([]);
		expect(Date.now() - started).toBeLessThan(500);
		expect(fetchImpl).toHaveBeenCalledOnce();
	});
});
