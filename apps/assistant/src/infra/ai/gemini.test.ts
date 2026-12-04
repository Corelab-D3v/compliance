import { describe, expect, it, vi } from "vitest";
import { geminiChat } from "./gemini.js";
import { AIBusyError, AIError } from "./nvidia.js";

const answer = (parts: object[], finishReason = "STOP") =>
	new Response(
		JSON.stringify({ candidates: [{ finishReason, content: { parts } }] }),
		{ status: 200 },
	);
const REPLY = { acao: "responder", resposta: "30 dias.", citacoes: ["S1"] };

const chat = (fetchImpl: typeof fetch, timeoutS = 5, temperature?: number) =>
	geminiChat({
		apiKey: "segredo-da-chave",
		model: "gemini-x-flash",
		timeoutS,
		temperature,
		baseUrl: "http://gemini.test/v1beta",
		fetchImpl,
		retryDelaysMs: [0, 0],
	});

describe("geminiChat", () => {
	it("manda prompt de sistema, pergunta e saída JSON; ignora partes de raciocínio", async () => {
		const fetchImpl = vi
			.fn<typeof fetch>()
			.mockResolvedValue(
				answer([
					{ text: "pensando...", thought: true },
					{ text: JSON.stringify(REPLY) },
				]),
			);
		await expect(chat(fetchImpl).completeJson("SYS", "USER")).resolves.toEqual(
			REPLY,
		);
		const [url, init] = fetchImpl.mock.calls[0];
		expect(url).toBe(
			"http://gemini.test/v1beta/models/gemini-x-flash:generateContent",
		);
		const headers = init?.headers as Record<string, string>;
		// Chave só no header próprio: Bearer junto faria o Google tratá-la como OAuth (401)
		expect(headers["x-goog-api-key"]).toBe("segredo-da-chave");
		expect(headers.authorization).toBeUndefined();
		expect(String(url)).not.toContain("segredo");
		const body = JSON.parse(String(init?.body));
		expect(body.systemInstruction.parts[0].text).toBe("SYS");
		expect(body.contents[0].parts[0].text).toBe("USER");
		expect(body.generationConfig.responseMimeType).toBe("application/json");
		// Sem temperatura configurada, fica a padrão do modelo
		expect(body.generationConfig.temperature).toBeUndefined();
	});

	it("temperatura configurada vai no pedido e no nome do membro", async () => {
		const fetchImpl = vi
			.fn<typeof fetch>()
			.mockResolvedValue(answer([{ text: JSON.stringify(REPLY) }]));
		const model = chat(fetchImpl, 5, 0);
		expect(model.model).toBe("gemini-x-flash@0");
		await model.completeJson("SYS", "USER");
		const body = JSON.parse(String(fetchImpl.mock.calls[0][1]?.body));
		expect(body.generationConfig.temperature).toBe(0);
	});

	it("429 tenta de novo; persistindo, AIBusyError", async () => {
		const tooMany = () => new Response("{}", { status: 429 });
		const retried = vi
			.fn<typeof fetch>()
			.mockResolvedValueOnce(tooMany())
			.mockResolvedValueOnce(answer([{ text: JSON.stringify(REPLY) }]));
		await expect(chat(retried).completeJson("S", "U")).resolves.toEqual(REPLY);

		const always = vi
			.fn<typeof fetch>()
			.mockImplementation(async () => tooMany());
		const err = await chat(always)
			.completeJson("S", "U")
			.catch((e: Error) => e);
		expect(err).toBeInstanceOf(AIBusyError);
		expect((err as Error).message).toBe("Gemini generateContent answered 429");
		expect(always).toHaveBeenCalledTimes(3);
	});

	it("503 (modelo sobrecarregado) tenta de novo como o 429", async () => {
		const retried = vi
			.fn<typeof fetch>()
			.mockResolvedValueOnce(new Response("{}", { status: 503 }))
			.mockResolvedValueOnce(answer([{ text: JSON.stringify(REPLY) }]));
		await expect(chat(retried).completeJson("S", "U")).resolves.toEqual(REPLY);
		expect(retried).toHaveBeenCalledTimes(2);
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
		expect((err as Error).message).toBe("Gemini generateContent answered 400");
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
		expect((err as Error).message).toBe(
			"Gemini generateContent request failed",
		);
	});

	it("resposta cortada, bloqueada, vazia ou fora do JSON é AIError", async () => {
		const cases = [
			answer([{ text: '{"acao":' }], "MAX_TOKENS"),
			answer([{ text: "{}" }], "SAFETY"),
			new Response(
				JSON.stringify({ promptFeedback: { blockReason: "SAFETY" } }),
			),
			answer([]),
			answer([{ text: "não é json" }]),
		];
		for (const res of cases) {
			const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(res);
			await expect(
				chat(fetchImpl).completeJson("S", "U"),
			).rejects.toBeInstanceOf(AIError);
		}
	});
});
