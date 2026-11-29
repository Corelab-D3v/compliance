import { describe, expect, it, vi } from "vitest";
import { AIError, nvidiaEmbedder } from "./nvidia.js";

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

	it("desiste depois de 3 tentativas com 429", async () => {
		const fetchImpl = vi
			.fn<typeof fetch>()
			.mockImplementation(async () => tooMany());
		await expect(
			embedder(fetchImpl).embed(["a"], "query"),
		).rejects.toBeInstanceOf(AIError);
		expect(fetchImpl).toHaveBeenCalledTimes(3);
	});

	it("não repete outros erros (500)", async () => {
		const fetchImpl = vi
			.fn<typeof fetch>()
			.mockResolvedValue(new Response("{}", { status: 500 }));
		await expect(
			embedder(fetchImpl).embed(["a"], "query"),
		).rejects.toBeInstanceOf(AIError);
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
