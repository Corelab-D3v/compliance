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
	};
	const service = new EvaluationsService({
		evaluationsRepository: repo as unknown as IEvaluationsRepository,
		storage: storage as unknown as IStorage | null,
		logger: { error: vi.fn() } as unknown as FastifyBaseLogger,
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
});
