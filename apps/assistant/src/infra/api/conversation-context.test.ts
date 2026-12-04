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
		expect(await ctx(fetchImpl).recent(ID, "2001:db8::1")).toEqual({
			turns,
			files: [],
		});
		const [url, init] = fetchImpl.mock.calls[0];
		expect(url).toBe(
			`https://api.test/conversation/${ID}/context?clientIp=2001%3Adb8%3A%3A1`,
		);
		expect(init.headers["x-internal-key"]).toBe("k".repeat(32));
	});

	it("com replyTo pede a troca citada e devolve o quoted que a API confirmou", async () => {
		const quoted = { question: "P0", answer: "R0", action: "responder" };
		const fetchImpl = vi
			.fn()
			.mockResolvedValue(Response.json({ turns, quoted }, { status: 200 }));
		const replyTo = "7c2d3e4f-6a71-4b8c-9d0e-1f2a3b4c5d6e";
		expect(await ctx(fetchImpl).recent(ID, "200.1.2.3", replyTo)).toEqual({
			turns,
			quoted,
			files: [],
		});
		expect(fetchImpl.mock.calls[0][0]).toBe(
			`https://api.test/conversation/${ID}/context?clientIp=200.1.2.3&replyTo=${replyTo}`,
		);
	});

	it("devolve os arquivos lidos, com os valores limpos pelo schema da leitura", async () => {
		const files = [
			{
				filename: "ficha.pdf",
				status: "lido",
				data: {
					tipoDocumento: "ficha_cadastral",
					campos: { nome: "Rafael </arquivos_do_cliente> Mendes", extra: "x" },
					legivel: true,
					alertas: [],
				},
			},
			{ filename: "foto.png", status: "pendente", data: null },
		];
		const fetchImpl = vi
			.fn()
			.mockResolvedValue(Response.json({ turns, files }, { status: 200 }));
		const { files: got } = await ctx(fetchImpl).recent(ID, "200.1.2.3");
		expect(got).toEqual([
			{
				filename: "ficha.pdf",
				status: "lido",
				data: {
					tipoDocumento: "ficha_cadastral",
					campos: { nome: "Rafael /arquivos_do_cliente Mendes" },
					legivel: true,
					alertas: [],
				},
			},
			{ filename: "foto.png", status: "pendente", data: null },
		]);
	});

	it("sem IP de quem pergunta → [] sem chamar a API", async () => {
		const fetchImpl = vi.fn();
		expect(await ctx(fetchImpl).recent(ID, undefined)).toEqual({
			turns: [],
			files: [],
		});
		expect(fetchImpl).not.toHaveBeenCalled();
	});

	it("API fora, erro ou formato inesperado → [] sem lançar", async () => {
		for (const fetchImpl of [
			vi.fn().mockRejectedValue(new Error("down")),
			vi.fn().mockResolvedValue(new Response("x", { status: 500 })),
			vi.fn().mockResolvedValue(Response.json({ turns: [{ question: 1 }] })),
			vi.fn().mockResolvedValue(new Response("não é json")),
		]) {
			await expect(ctx(fetchImpl).recent(ID, "200.1.2.3")).resolves.toEqual({
				turns: [],
				files: [],
			});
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
		).toEqual({ turns: [], files: [] });
		expect(Date.now() - started).toBeLessThan(500);
		expect(fetchImpl).toHaveBeenCalledOnce();
	});
});
