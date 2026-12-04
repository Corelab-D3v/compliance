import type { FastifyBaseLogger } from "fastify";
import { describe, expect, it, vi } from "vitest";
import { assistantAttachmentReader } from "./attachment-reader.js";

const ID = "4b1c2d3e-5f60-4a7b-8c9d-0e1f2a3b4c5d";
const data = {
	tipoDocumento: "comprovante_endereco",
	campos: { endereco: "Rua do Farol Imaginário, 88" },
	legivel: true,
	alertas: [],
};
const logs: unknown[] = [];
const logger = {
	warn: (...a: unknown[]) => logs.push(a),
} as unknown as FastifyBaseLogger;
const reader = (fetchImpl: typeof fetch) =>
	assistantAttachmentReader({
		assistantUrl: "http://assistant.test",
		internalKey: "k".repeat(32),
		fetchImpl,
		logger,
	});

describe("assistantAttachmentReader", () => {
	it("pede a leitura com a chave interna e devolve lido", async () => {
		const fetchImpl = vi
			.fn<typeof fetch>()
			.mockResolvedValue(Response.json(data));
		await expect(
			reader(fetchImpl).read({ id: ID, mime: "image/png" }),
		).resolves.toEqual({
			status: "lido",
			data,
		});
		const [url, init] = fetchImpl.mock.calls[0];
		expect(String(url)).toBe("http://assistant.test/attachment-extraction");
		expect(
			(init?.headers as Record<string, string> | undefined)?.["x-internal-key"],
		).toBe("k".repeat(32));
		expect(JSON.parse(String(init?.body))).toEqual({
			attachmentId: ID,
			mime: "image/png",
		});
	});

	it('guarda o resumo de um arquivo "outro"', async () => {
		const outro = {
			tipoDocumento: "outro",
			campos: {},
			legivel: true,
			alertas: [],
			resumo: "Lista de exercícios com gabarito; não é documento de cadastro",
		};
		const fetchImpl = vi
			.fn<typeof fetch>()
			.mockResolvedValue(Response.json(outro));
		await expect(
			reader(fetchImpl).read({ id: ID, mime: "image/png" }),
		).resolves.toEqual({ status: "lido", data: outro });
	});

	it("ilegível vira ilegivel; 503, erro ou formato inválido viram indisponivel sem lançar", async () => {
		const ilegivel = vi
			.fn<typeof fetch>()
			.mockResolvedValue(Response.json({ ...data, legivel: false }));
		expect(
			(await reader(ilegivel).read({ id: ID, mime: "image/png" })).status,
		).toBe("ilegivel");
		for (const fetchImpl of [
			vi
				.fn<typeof fetch>()
				.mockResolvedValue(new Response("", { status: 503 })),
			vi.fn<typeof fetch>().mockRejectedValue(new Error("down")),
			vi.fn<typeof fetch>().mockResolvedValue(
				Response.json({
					...data,
					tipoDocumento: "passaporte",
					campos: { nome: "Rafael Mendes" },
				}),
			),
		])
			await expect(
				reader(fetchImpl).read({ id: ID, mime: "image/png" }),
			).resolves.toEqual({
				status: "indisponivel",
				data: null,
			});
		// Nada do conteúdo no log
		expect(JSON.stringify(logs)).not.toContain("Rafael");
	});
});
