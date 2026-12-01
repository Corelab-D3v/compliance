import { describe, expect, it, vi } from "vitest";
import {
	AIBusyError,
	AIError,
	nvidiaEmbedder,
	nvidiaSpeech,
} from "./nvidia.js";

const ok = () =>
	new Response(JSON.stringify({ data: [{ index: 0, embedding: [1, 2] }] }), {
		status: 200,
	});
const tooMany = (retryAfter?: string) =>
	new Response("{}", {
		status: 429,
		headers: retryAfter ? { "retry-after": retryAfter } : {},
	});

const embedder = (fetchImpl: typeof fetch, retryDelaysMs = [0, 0]) =>
	nvidiaEmbedder({
		apiKey: "k",
		baseUrl: "http://nvidia.test",
		timeoutS: 5,
		model: "m",
		fetchImpl,
		retryDelaysMs,
	});

describe("nvidia: limite de requisições (429)", () => {
	it("tenta de novo depois de um 429 e devolve a resposta", async () => {
		const fetchImpl = vi
			.fn<typeof fetch>()
			.mockResolvedValueOnce(tooMany())
			.mockResolvedValueOnce(ok());
		await expect(embedder(fetchImpl).embed(["a"], "query")).resolves.toEqual([
			[1, 2],
		]);
		expect(fetchImpl).toHaveBeenCalledTimes(2);
	});

	it("desiste depois de 3 tentativas com 429: AIBusyError (também AIError)", async () => {
		const fetchImpl = vi
			.fn<typeof fetch>()
			.mockImplementation(async () => tooMany());
		const err = await embedder(fetchImpl)
			.embed(["a"], "query")
			.catch((e) => e);
		expect(err).toBeInstanceOf(AIBusyError);
		expect(err).toBeInstanceOf(AIError);
		expect(fetchImpl).toHaveBeenCalledTimes(3);
	});

	it("não repete outros erros (500)", async () => {
		const fetchImpl = vi
			.fn<typeof fetch>()
			.mockResolvedValue(new Response("{}", { status: 500 }));
		const err = await embedder(fetchImpl)
			.embed(["a"], "query")
			.catch((e) => e);
		expect(err).toBeInstanceOf(AIError);
		expect(err).not.toBeInstanceOf(AIBusyError);
		expect(fetchImpl).toHaveBeenCalledTimes(1);
	});

	it("respeita Retry-After, com teto de 4 s", async () => {
		vi.useFakeTimers();
		try {
			const fetchImpl = vi
				.fn<typeof fetch>()
				.mockResolvedValueOnce(tooMany("60"))
				.mockResolvedValueOnce(ok());
			const result = embedder(fetchImpl, [1000, 3000]).embed(["a"], "query");
			await vi.advanceTimersByTimeAsync(3999);
			expect(fetchImpl).toHaveBeenCalledTimes(1);
			await vi.advanceTimersByTimeAsync(1);
			await expect(result).resolves.toEqual([[1, 2]]);
		} finally {
			vi.useRealTimers();
		}
	});
});

describe("nvidia: voz (Magpie TTS)", () => {
	const WAV = new Uint8Array([82, 73, 70, 70, 1, 2, 3]);
	const speech = (fetchImpl: typeof fetch, timeoutS = 5) =>
		nvidiaSpeech({
			apiKey: "segredo-da-chave",
			url: "http://tts.test/v1/audio/synthesize",
			voice: "Magpie-Multilingual.PT-BR.Isabela",
			timeoutS,
			fetchImpl,
			retryDelaysMs: [0, 0],
		});

	it("manda multipart com texto, idioma e voz, e devolve o WAV", async () => {
		const fetchImpl = vi
			.fn<typeof fetch>()
			.mockResolvedValue(new Response(WAV, { status: 200 }));
		const audio = await speech(fetchImpl).synthesize("Taxa de US$ 10.");
		expect([...audio]).toEqual([...WAV]);
		const [url, init] = fetchImpl.mock.calls[0];
		expect(url).toBe("http://tts.test/v1/audio/synthesize");
		const form = init?.body as FormData;
		expect(form.get("text")).toBe("Taxa de US$ 10.");
		expect(form.get("language")).toBe("pt-BR");
		expect(form.get("voice")).toBe("Magpie-Multilingual.PT-BR.Isabela");
		expect(form.get("encoding")).toBe("LINEAR_PCM");
		// O fetch põe o boundary: content-type manual quebraria o multipart
		expect(init?.headers).toEqual({
			authorization: "Bearer segredo-da-chave",
		});
	});

	it("tenta de novo depois de um 429", async () => {
		const fetchImpl = vi
			.fn<typeof fetch>()
			.mockResolvedValueOnce(tooMany())
			.mockResolvedValueOnce(new Response(WAV, { status: 200 }));
		await expect(speech(fetchImpl).synthesize("oi")).resolves.toHaveLength(
			WAV.length,
		);
		expect(fetchImpl).toHaveBeenCalledTimes(2);
	});

	it("erro não vaza o corpo nem a chave", async () => {
		const fetchImpl = vi
			.fn<typeof fetch>()
			.mockResolvedValue(
				new Response("eco: Bearer segredo-da-chave texto=oi", { status: 400 }),
			);
		const error = await speech(fetchImpl)
			.synthesize("oi")
			.catch((e: Error) => e);
		expect(error).toBeInstanceOf(AIError);
		expect((error as Error).message).toBe(
			"NVIDIA /audio/synthesize answered 400",
		);
		expect(JSON.stringify(error)).not.toContain("segredo");
		expect(fetchImpl).toHaveBeenCalledTimes(1);
	});

	it("timeout vira AIError", async () => {
		// Fetch que só termina quando o signal do timeout aborta
		const fetchImpl = vi.fn<typeof fetch>(
			(_url, init) =>
				new Promise((_resolve, reject) =>
					init?.signal?.addEventListener("abort", () =>
						reject(init.signal?.reason),
					),
				),
		);
		const error = await speech(fetchImpl, 0.01)
			.synthesize("oi")
			.catch((e: Error) => e);
		expect(error).toBeInstanceOf(AIError);
		expect((error as Error).message).toBe(
			"NVIDIA /audio/synthesize request failed",
		);
	});

	it("áudio vazio é erro", async () => {
		const fetchImpl = vi
			.fn<typeof fetch>()
			.mockResolvedValue(new Response(new Uint8Array(), { status: 200 }));
		await expect(speech(fetchImpl).synthesize("oi")).rejects.toBeInstanceOf(
			AIError,
		);
	});
});
