import { randomUUID } from "node:crypto";
import type { FastifyBaseLogger } from "fastify";
import { AppError, NotFoundError } from "@/core/errors/index.js";
import type { CacheService } from "@/infra/cache/cache.service.js";
import type { IStorage } from "@/infra/storage/r2.js";
import type { IEvaluationsRepository } from "@/modules/evaluations/interfaces/evaluations.repository.interface.js";
import type { IEvaluationsService } from "@/modules/evaluations/interfaces/evaluations.service.interface.js";
import type {
	CreateEvaluationBody,
	ListEvaluationsQuery,
} from "@/modules/evaluations/schemas/index.js";

// Painel lê a cada visita; só muda quando uma rodada de avaliação é gravada
export const EVALUATIONS_CACHE = "cache:evaluations";
const CACHE_TTL_SECONDS = 30;

export class EvaluationsService implements IEvaluationsService {
	private repo: IEvaluationsRepository;
	private storage: IStorage | null;
	private logger: FastifyBaseLogger;
	private cache: CacheService;

	constructor({
		evaluationsRepository,
		storage,
		logger,
		cache,
	}: {
		evaluationsRepository: IEvaluationsRepository;
		storage: IStorage | null;
		logger: FastifyBaseLogger;
		cache: CacheService;
	}) {
		this.repo = evaluationsRepository;
		this.storage = storage;
		this.logger = logger;
		this.cache = cache;
	}

	private requireStorage() {
		if (!this.storage)
			throw new AppError(
				"Armazenamento (R2) não configurado",
				503,
				"STORAGE_UNAVAILABLE",
			);
		return this.storage;
	}

	async create({ report, ...meta }: CreateEvaluationBody) {
		const storage = this.requireStorage();
		// R2 primeiro: se falhar, não fica linha apontando para relatório inexistente
		const r2Key = `evaluations/${randomUUID()}.json`;
		await storage.put(
			r2Key,
			Buffer.from(JSON.stringify(report ?? null)),
			"application/json",
		);
		try {
			const row = await this.repo.create({ ...meta, r2Key });
			await this.cache.del(EVALUATIONS_CACHE);
			return row;
		} catch (error) {
			this.logger.error(
				{ r2Key, err: error },
				"Relatório gravado no R2 sem linha no banco (chave órfã)",
			);
			throw error;
		}
	}

	async list({ page, limit }: ListEvaluationsQuery) {
		return this.cache.remember(
			EVALUATIONS_CACHE,
			`list:${page}:${limit}`,
			CACHE_TTL_SECONDS,
			async () => {
				const { rows, total } = await this.repo.findAll({ page, limit });
				return {
					data: rows,
					meta: { total, page, limit, totalPages: Math.ceil(total / limit) },
				};
			},
		);
	}

	async latest() {
		const row = await this.cache.remember(
			EVALUATIONS_CACHE,
			"latest",
			CACHE_TTL_SECONDS,
			() => this.repo.findLatest(),
		);
		if (!row)
			throw new AppError(
				"Nenhuma avaliação registrada ainda. Rode `npm run eval` com API_URL e INTERNAL_API_KEY.",
				404,
				"NOT_FOUND",
			);
		return row;
	}

	async reportUrl(id: string) {
		const storage = this.requireStorage();
		const row = await this.repo.findById(id);
		if (!row) throw new NotFoundError("Evaluation", id);
		return storage.signedUrl(row.r2Key, `avaliacao-${id}.json`);
	}
}
