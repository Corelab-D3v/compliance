import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { z } from "zod";
import { ingest } from "@/assistant/ingest.js";
import { loadCorpus } from "@/corpus/parse.js";
import { memoryStore } from "@/store/vector-store.js";
import { fakeChat, fakeEmbedder } from "@/testing.js";
import { buildApp } from "./app.js";

// Cópia do contrato que apps/web valida (features/assistant/types): se a API mudar, este teste quebra.
const webAnswerSchema = z.object({
	action: z.enum(["responder", "abster_e_encaminhar", "manter_fontes"]),
	answer: z.string(),
	sources: z.array(
		z.object({
			document: z.string(),
			version: z.string(),
			item: z.string(),
			excerpt: z.string(),
		}),
	),
});

describe("POST /questions", () => {
	const store = memoryStore();
	let app: Awaited<ReturnType<typeof buildApp>>;

	beforeAll(async () => {
		const { chunks } = await loadCorpus(path.resolve("corpus"));
		await ingest(fakeEmbedder, store, chunks);
		app = await buildApp({
			embedder: fakeEmbedder,
			chat: fakeChat({
				acao: "responder",
				resposta: "A taxa é de US$ 10.",
				citacoes: ["S1"],
			}),
			store,
			topK: 4,
			rateLimitMax: 100,
			askRateLimitMax: 3,
			isIngested: () => true,
		});
	});
	afterAll(() => app.close());

	it("responde no formato que o front espera", async () => {
		const res = await app.inject({
			method: "POST",
			url: "/questions",
			payload: { question: "Qual a taxa fixa?", referenceDate: "2026-10-28" },
		});
		expect(res.statusCode).toBe(200);
		expect(webAnswerSchema.safeParse(res.json()).success).toBe(true);
	});

	it("rejeita pergunta vazia e data inválida", async () => {
		for (const payload of [
			{ question: "" },
			{ question: "Qual a taxa?", referenceDate: "28/10/2026" },
		]) {
			const res = await app.inject({
				method: "POST",
				url: "/questions",
				payload,
			});
			expect(res.statusCode).toBe(400);
		}
	});

	it("limita perguntas por IP", async () => {
		const codes: number[] = [];
		for (let i = 0; i < 4; i++) {
			const res = await app.inject({
				method: "POST",
				url: "/questions",
				payload: { question: "Qual a taxa fixa?" },
				remoteAddress: "10.0.0.9",
			});
			codes.push(res.statusCode);
		}
		expect(codes.at(-1)).toBe(429);
	});

	it("health e ready", async () => {
		expect((await app.inject({ url: "/health" })).statusCode).toBe(200);
		expect((await app.inject({ url: "/ready" })).json().checks.corpus).toBe(
			"indexed",
		);
	});
});
