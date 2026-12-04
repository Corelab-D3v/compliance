import type { FastifyBaseLogger } from "fastify";
import { describe, expect, it, vi } from "vitest";
import { CacheService } from "@/infra/cache/cache.service.js";
import type { IStorage } from "@/infra/storage/r2.js";
import type { IEvaluationsRepository } from "@/modules/evaluations/interfaces/evaluations.repository.interface.js";
import type { CreateEvaluationBody } from "@/modules/evaluations/schemas/index.js";
import { fakeRedis } from "@/testing/fake-redis.js";
import { EvaluationsService } from "./evaluations.service.js";

const r = (ok: number, total: number) => ({ ok, total });
const set = (name: "desenvolvimento" | "holdout" | "total") => ({
	name,
	retrieval: r(1, 1),
	action: r(1, 1),
	citation: r(1, 1),
	pass: r(1, 1),
});
const body: CreateEvaluationBody = {
	promptVersion: "v3",
	chatModel: "nemotron",
	embedModel: "embed",
	topK: 6,
	corpusHash: "abc",
	summary: {
		sets: [set("desenvolvimento"), set("holdout"), set("total")],
		categories: [{ name: "respondível", pass: r(1, 1) }],
		failures: [],
	},
	report: { generatedAt: "2026-11-29", rows: [{ id: "q1", extra: true }] },
};

const setup = ({
	storage = {
		put: vi.fn().mockResolvedValue(undefined),
		signedUrl: vi.fn().mockResolvedValue("https://signed"),
	} as Record<string, ReturnType<typeof vi.fn>> | null,
	latest = null as unknown,
	cache = new CacheService({ redis: null }),
} = {}) => {
	const repo = {
		create: vi.fn(async (row: Record<string, unknown>) => ({
			id: "e1",
			createdAt: new Date(),
			...row,
		})),
		findAll: vi.fn(),
		findLatest: vi.fn().mockResolvedValue(latest),
		findById: vi.fn().mockResolvedValue(null),
		findByIds: vi.fn().mockResolvedValue([]),
	};
	const service = new EvaluationsService({
		evaluationsRepository: repo as unknown as IEvaluationsRepository,
		storage: storage as unknown as IStorage | null,
		logger: { error: vi.fn(), warn: vi.fn() } as unknown as FastifyBaseLogger,
		cache,
	});
	return { service, repo, storage };
};

describe("EvaluationsService", () => {
	it("grava o relatório no R2 e o resumo no banco", async () => {
		const { service, repo, storage } = setup();
		await service.create(body);
		const [key, buffer, mime] = storage?.put.mock.calls[0] ?? [];
		expect(key).toMatch(/^evaluations\/[0-9a-f-]{36}\.json$/);
		expect(mime).toBe("application/json");
		expect(JSON.parse((buffer as Buffer).toString())).toEqual(body.report);
		expect(repo.create).toHaveBeenCalledWith({
			promptVersion: "v3",
			chatModel: "nemotron",
			embedModel: "embed",
			topK: 6,
			corpusHash: "abc",
			summary: body.summary,
			r2Key: key,
		});
		// R2 antes do banco
		expect(storage?.put.mock.invocationCallOrder[0]).toBeLessThan(
			repo.create.mock.invocationCallOrder[0],
		);
	});

	it("falha no R2 não grava no banco", async () => {
		const { service, repo } = setup({
			storage: {
				put: vi.fn().mockRejectedValue(new Error("R2 fora")),
				signedUrl: vi.fn(),
			},
		});
		await expect(service.create(body)).rejects.toThrow("R2 fora");
		expect(repo.create).not.toHaveBeenCalled();
	});

	it("sem R2 configurado é 503 e não grava no banco", async () => {
		const { service, repo } = setup({ storage: null });
		await expect(service.create(body)).rejects.toMatchObject({
			statusCode: 503,
		});
		expect(repo.create).not.toHaveBeenCalled();
	});

	it("latest sem avaliações é 404", async () => {
		const { service } = setup();
		await expect(service.latest()).rejects.toMatchObject({
			statusCode: 404,
			code: "NOT_FOUND",
		});
	});

	it("reportUrl assina a chave do R2", async () => {
		const { service, repo, storage } = setup();
		repo.findById.mockResolvedValue({ id: "e1", r2Key: "evaluations/e1.json" });
		expect(await service.reportUrl("e1")).toBe("https://signed");
		expect(storage?.signedUrl).toHaveBeenCalledWith(
			"evaluations/e1.json",
			"avaliacao-e1.json",
		);
	});

	it("cacheia lista e última rodada; gravar uma rodada invalida", async () => {
		const { service, repo } = setup({
			latest: { id: "e0" },
			cache: new CacheService({ redis: fakeRedis() }),
		});
		repo.findAll.mockResolvedValue({ rows: [], total: 0 });
		await service.latest();
		await service.latest();
		await service.list({ page: 1, limit: 20 });
		await service.list({ page: 1, limit: 20 });
		expect(repo.findLatest).toHaveBeenCalledTimes(1);
		expect(repo.findAll).toHaveBeenCalledTimes(1);

		await service.create(body);
		await service.latest();
		await service.list({ page: 1, limit: 20 });
		expect(repo.findLatest).toHaveBeenCalledTimes(2);
		expect(repo.findAll).toHaveBeenCalledTimes(2);
	});

	describe("compare", () => {
		const evalRow = (
			id: string,
			promptVersion: string,
			chatModel = "nemotron",
		) => ({
			id,
			createdAt: new Date(),
			...body,
			promptVersion,
			chatModel,
			r2Key: `evaluations/${id}.json`,
		});
		const reports: Record<string, string | null> = {
			"evaluations/a.json": JSON.stringify({
				rows: [{ id: "Q01", pass: true }],
			}),
			"evaluations/b.json": JSON.stringify({
				rows: [{ id: "Q01", pass: false }],
			}),
			"evaluations/c.json": null,
			"evaluations/d.json": "{não é json",
		};
		const storage = () => ({
			put: vi.fn(),
			signedUrl: vi.fn(),
			get: vi.fn(async (key: string) => reports[key] ?? null),
		});

		it("com ids: na ordem pedida, lendo os relatórios do R2", async () => {
			const { service, repo } = setup({ storage: storage() });
			repo.findByIds.mockResolvedValue([
				evalRow("a", "v5"),
				evalRow("b", "v5+grafo"),
			]);
			const out = await service.compare(["b", "a"]);
			expect(repo.findByIds).toHaveBeenCalledWith(["b", "a"]);
			expect(out.runs.map((x) => x.id)).toEqual(["b", "a"]);
			expect(out.questions[0]).toMatchObject({ id: "Q01", differs: true });
			expect(out.questions[0].results.map((x) => x?.pass)).toEqual([
				false,
				true,
			]);
		});

		it("id inexistente é 404 com o id", async () => {
			const { service, repo } = setup({ storage: storage() });
			repo.findByIds.mockResolvedValue([evalRow("a", "v5")]);
			await expect(service.compare(["a", "zzz"])).rejects.toMatchObject({
				statusCode: 404,
				message: expect.stringContaining("zzz"),
			});
		});

		it("relatório sumido ou ilegível vira coluna vazia, sem erro", async () => {
			const { service, repo } = setup({ storage: storage() });
			repo.findByIds.mockResolvedValue([
				evalRow("a", "v5"),
				evalRow("c", "v4"),
				evalRow("d", "v3"),
			]);
			const out = await service.compare(["a", "c", "d"]);
			expect(out.runs.map((x) => x.reportAvailable)).toEqual([
				true,
				false,
				false,
			]);
			expect(out.questions[0].results).toEqual([
				{ pass: true, action: null, failure: null },
				null,
				null,
			]);
		});

		it("sem ids: a mais recente de cada modo, até 4", async () => {
			const { service, repo } = setup({ storage: storage() });
			repo.findAll.mockResolvedValue({
				rows: [
					evalRow("a", "v5+grafo+claude", "claude"),
					evalRow("b", "v5+grafo+ensemble", "ensemble:x+y"),
					evalRow("c", "v5+grafo+ensemble", "ensemble:x+y"),
					evalRow("d", "v5+grafo"),
					evalRow("e", "v5"),
					evalRow("f", "v4"),
				],
				total: 6,
			});
			const out = await service.compare();
			expect(repo.findAll).toHaveBeenCalledWith({ page: 1, limit: 100 });
			expect(out.runs.map((x) => x.id)).toEqual(["a", "b", "d", "e"]);
		});

		describe("compareOptions", () => {
			const withPass = (id: string, pv: string, model: string, ok: number) => ({
				...evalRow(id, pv, model),
				summary: {
					...body.summary,
					sets: body.summary.sets.map((s) => ({ ...s, pass: r(ok, 10) })),
				},
			});
			const rows = [
				withPass("a", "v5+claude", "claude", 8),
				withPass("b", "v5+gemini", "gemini", 9),
				withPass("c", "v5+claude", "claude", 10), // antiga do mesmo modo: some
				withPass("d", "v5", "nemotron", 8),
			];

			it("só a mais recente de cada modo; prova maior primeiro, depois acerto desc", async () => {
				const { service, repo } = setup({ storage: storage() });
				repo.findAll.mockResolvedValue({ rows, total: 4 });
				const out = await service.compareOptions();
				// "d" não tem relatório: conta as 10 perguntas do resumo e vem antes das provas de 1 pergunta
				expect(out.map((x) => x.id)).toEqual(["d", "b", "a"]);
				expect(out[0].questionCount).toBe(10);
				expect(out[1]).toMatchObject({
					questionCount: 1,
					pass: r(9, 10),
				});
			});

			it("cache invalidado por rodada nova", async () => {
				const st = storage();
				const ctx = setup({
					storage: { ...st, put: vi.fn().mockResolvedValue(undefined) },
					cache: new CacheService({ redis: fakeRedis() }),
				});
				ctx.repo.findAll.mockResolvedValue({ rows, total: 4 });
				await ctx.service.compareOptions();
				await ctx.service.compareOptions();
				expect(ctx.repo.findAll).toHaveBeenCalledTimes(1);
				await ctx.service.create(body);
				await ctx.service.compareOptions();
				expect(ctx.repo.findAll).toHaveBeenCalledTimes(2);
			});

			it("sem rodadas é 404", async () => {
				const { service, repo } = setup({ storage: storage() });
				repo.findAll.mockResolvedValue({ rows: [], total: 0 });
				await expect(service.compareOptions()).rejects.toMatchObject({
					statusCode: 404,
				});
			});
		});

		it("sem ids e sem rodadas é 404; sem R2 é 503", async () => {
			const { service, repo } = setup({ storage: storage() });
			repo.findAll.mockResolvedValue({ rows: [], total: 0 });
			await expect(service.compare()).rejects.toMatchObject({
				statusCode: 404,
			});
			const noR2 = setup({ storage: null });
			await expect(noR2.service.compare(["a", "b"])).rejects.toMatchObject({
				statusCode: 503,
			});
		});

		const cached = () => {
			const st = storage();
			const redis = fakeRedis();
			const ctx = setup({
				storage: { ...st, put: vi.fn().mockResolvedValue(undefined) },
				cache: new CacheService({ redis }),
			});
			return { ...ctx, st, redis };
		};

		it("com ids: cache longo; gravar uma rodada não invalida (rodadas não mudam)", async () => {
			const { service, repo, st } = cached();
			repo.findByIds.mockResolvedValue([
				evalRow("a", "v5"),
				evalRow("b", "v4"),
			]);
			const first = await service.compare(["a", "b"]);
			expect(await service.compare(["a", "b"])).toEqual(
				JSON.parse(JSON.stringify(first)),
			);
			await service.create(body);
			await service.compare(["a", "b"]);
			expect(repo.findByIds).toHaveBeenCalledTimes(1);
			expect(st.get).toHaveBeenCalledTimes(2);
		});

		it("relatório em cache por id: outra combinação não relê o R2; ordem trocada é outra resposta", async () => {
			const { service, repo, st, redis } = cached();
			repo.findByIds.mockResolvedValue([
				evalRow("a", "v5"),
				evalRow("b", "v4"),
			]);
			await service.compare(["a", "b"]);
			const swapped = await service.compare(["b", "a"]);
			expect(st.get).toHaveBeenCalledTimes(2);
			expect(repo.findByIds).toHaveBeenCalledTimes(2);
			expect(swapped.runs.map((x) => x.id)).toEqual(["b", "a"]);
			// Guarda só o que a comparação usa, não o relatório inteiro
			expect(
				JSON.parse(redis.strings.get("evaluation:report:a") ?? "null"),
			).toMatchObject({ rows: [{ id: "Q01", pass: true }] });
		});

		it("relatório ausente ou ilegível não fica em cache", async () => {
			const { service, repo, st, redis } = cached();
			repo.findByIds.mockResolvedValue([
				evalRow("a", "v5"),
				evalRow("c", "v4"),
				evalRow("d", "v3"),
			]);
			await service.compare(["a", "c", "d"]);
			await service.compare(["a", "c", "d"]);
			expect([...redis.strings.keys()]).toEqual(["evaluation:report:a"]);
			// a: 1 leitura (cache); c e d: relidos a cada vez
			expect(st.get).toHaveBeenCalledTimes(5);
		});

		it("sem ids: cache curto que gravar uma rodada invalida", async () => {
			const { service, repo } = cached();
			repo.findAll.mockResolvedValue({
				rows: [evalRow("a", "v5"), evalRow("b", "v4")],
				total: 2,
			});
			await service.compare();
			await service.compare();
			expect(repo.findAll).toHaveBeenCalledTimes(1);
			await service.create(body);
			await service.compare();
			expect(repo.findAll).toHaveBeenCalledTimes(2);
		});

		it("lê os relatórios do R2 em paralelo", async () => {
			const st = storage();
			let pending = 0;
			let peak = 0;
			st.get.mockImplementation(async (key: string) => {
				peak = Math.max(peak, ++pending);
				await new Promise((r) => setTimeout(r, 5));
				pending--;
				return reports[key] ?? null;
			});
			const { service, repo } = setup({ storage: st });
			repo.findByIds.mockResolvedValue([
				evalRow("a", "v5"),
				evalRow("b", "v4"),
			]);
			await service.compare(["a", "b"]);
			expect(peak).toBe(2);
		});
	});
});
