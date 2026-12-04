import { describe, expect, it, vi } from "vitest";
import { AIReplyError, anthropicChat, anthropicReader } from "./anthropic.js";
import { AIBusyError, AIError } from "./nvidia.js";

const answer = (content: object[], stop_reason = "end_turn") =>
	new Response(JSON.stringify({ stop_reason, content }), { status: 200 });
const REPLY = { acao: "responder", resposta: "30 dias.", citacoes: ["S1"] };

const chat = (fetchImpl: typeof fetch, timeoutS = 5, temperature?: number) =>
	anthropicChat({
		apiKey: "segredo-da-chave",
		model: "claude-x",
		timeoutS,
		temperature,
		baseUrl: "http://anthropic.test/v1",
		fetchImpl,
		retryDelaysMs: [0, 0],
	});

describe("anthropicChat", () => {
	it("manda system no campo próprio, pergunta e headers; ignora raciocínio", async () => {
		const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(
			answer([
				{ type: "thinking", thinking: "" },
				{ type: "text", text: JSON.stringify(REPLY) },
			]),
		);
		await expect(chat(fetchImpl).completeJson("SYS", "USER")).resolves.toEqual(
			REPLY,
		);
		const [url, init] = fetchImpl.mock.calls[0];
		expect(url).toBe("http://anthropic.test/v1/messages");
		const headers = init?.headers as Record<string, string>;
		expect(headers["x-api-key"]).toBe("segredo-da-chave");
		expect(headers["anthropic-version"]).toBe("2023-06-01");
		expect(headers.authorization).toBeUndefined();
		expect(String(url)).not.toContain("segredo");
		const body = JSON.parse(String(init?.body));
		expect(body.model).toBe("claude-x");
		expect(body.system).toBe("SYS");
		expect(body.messages).toEqual([{ role: "user", content: "USER" }]);
		// Sem temperatura configurada, fica a padrão do modelo
		expect(body.temperature).toBeUndefined();
	});

	it("temperatura configurada vai no pedido e no nome do membro", async () => {
		const fetchImpl = vi
			.fn<typeof fetch>()
			.mockResolvedValue(
				answer([{ type: "text", text: JSON.stringify(REPLY) }]),
			);
		const model = chat(fetchImpl, 5, 0);
		expect(model.model).toBe("claude-x@0");
		await model.completeJson("SYS", "USER");
		const body = JSON.parse(String(fetchImpl.mock.calls[0][1]?.body));
		expect(body.temperature).toBe(0);
	});

	it("aceita o JSON dentro de cerca ```json", async () => {
		const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(
			answer([
				{
					type: "text",
					text: `\`\`\`json\n${JSON.stringify(REPLY)}\n\`\`\``,
				},
			]),
		);
		await expect(chat(fetchImpl).completeJson("S", "U")).resolves.toEqual(
			REPLY,
		);
	});

	it("429 e 529 (overloaded) tentam de novo; persistindo, AIBusyError", async () => {
		const retried = vi
			.fn<typeof fetch>()
			.mockResolvedValueOnce(new Response("{}", { status: 529 }))
			.mockResolvedValueOnce(
				answer([{ type: "text", text: JSON.stringify(REPLY) }]),
			);
		await expect(chat(retried).completeJson("S", "U")).resolves.toEqual(REPLY);

		for (const status of [429, 529]) {
			const always = vi
				.fn<typeof fetch>()
				.mockImplementation(async () => new Response("{}", { status }));
			const err = await chat(always)
				.completeJson("S", "U")
				.catch((e: Error) => e);
			expect(err).toBeInstanceOf(AIBusyError);
			expect((err as Error).message).toBe(
				`Anthropic messages answered ${status}`,
			);
			expect(always).toHaveBeenCalledTimes(3);
		}
	});

	it("erro não vaza o corpo nem a chave", async () => {
		const fetchImpl = vi
			.fn<typeof fetch>()
			.mockResolvedValue(
				new Response("eco: segredo-da-chave texto=oi", { status: 400 }),
			);
		const err = await chat(fetchImpl)
			.completeJson("S", "U")
			.catch((e: Error) => e);
		expect(err).toBeInstanceOf(AIError);
		expect(err).not.toBeInstanceOf(AIBusyError);
		expect((err as Error).message).toBe("Anthropic messages answered 400");
		expect(JSON.stringify(err)).not.toContain("segredo");
		expect(fetchImpl).toHaveBeenCalledTimes(1);
	});

	it("timeout vira AIError", async () => {
		const fetchImpl = vi.fn<typeof fetch>(
			(_url, init) =>
				new Promise((_resolve, reject) =>
					init?.signal?.addEventListener("abort", () =>
						reject(init.signal?.reason),
					),
				),
		);
		const err = await chat(fetchImpl, 0.01)
			.completeJson("S", "U")
			.catch((e: Error) => e);
		expect(err).toBeInstanceOf(AIError);
		expect((err as Error).message).toBe("Anthropic messages request failed");
	});

	it("resposta cortada, recusada, vazia ou fora do JSON é AIError", async () => {
		const cases = [
			answer([{ type: "text", text: '{"acao":' }], "max_tokens"),
			answer([{ type: "text", text: "{}" }], "refusal"),
			answer([]),
			answer([{ type: "text", text: "não é json" }]),
		];
		for (const res of cases) {
			const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(res);
			await expect(
				chat(fetchImpl).completeJson("S", "U"),
			).rejects.toBeInstanceOf(AIError);
		}
	});
});

describe("anthropicReader", () => {
	const reader = (fetchImpl: typeof fetch) =>
		anthropicReader({
			apiKey: "k",
			model: "claude-x",
			timeoutS: 5,
			baseUrl: "http://anthropic.test/v1",
			fetchImpl,
			retryDelaysMs: [0, 0],
		});
	const PDF = { mime: "application/pdf", data: Buffer.from("%PDF") };

	it("teto de saída maior que o da resposta: extrato longo cabe", async () => {
		const fetchImpl = vi
			.fn<typeof fetch>()
			.mockResolvedValue(answer([{ type: "text", text: "{}" }]));
		await reader(fetchImpl).readJson("S", PDF, "I");
		const body = JSON.parse(String(fetchImpl.mock.calls[0][1]?.body));
		expect(body.max_tokens).toBe(16384);
	});

	it("JSON cortado (max_tokens ou texto incompleto) e vazio: AIReplyError, que vale nova tentativa", async () => {
		const cut =
			'{"tipoDocumento":"declaracao_origem","campos":{"valores":[{"descricao":"Transf';
		for (const res of [
			answer([{ type: "text", text: cut }], "max_tokens"),
			answer([{ type: "text", text: cut }]),
			answer([]),
		]) {
			const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(res);
			await expect(
				reader(fetchImpl).readJson("S", PDF, "I"),
			).rejects.toBeInstanceOf(AIReplyError);
		}
		// Recusa não é formato: não se repete
		const refused = vi
			.fn<typeof fetch>()
			.mockResolvedValue(answer([{ type: "text", text: "{}" }], "refusal"));
		const err = await reader(refused)
			.readJson("S", PDF, "I")
			.catch((e: Error) => e);
		expect(err).toBeInstanceOf(AIError);
		expect(err).not.toBeInstanceOf(AIReplyError);
	});
});
