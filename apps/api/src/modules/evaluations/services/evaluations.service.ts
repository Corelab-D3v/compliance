import { randomUUID } from "node:crypto";
import type { FastifyBaseLogger } from "fastify";
import { AppError, NotFoundError } from "@/core/errors/index.js";
import type { CacheService } from "@/infra/cache/cache.service.js";
import type { EvaluationRow } from "@/infra/db/schema/index.js";
import type { IStorage } from "@/infra/storage/r2.js";
import type { IEvaluationsRepository } from "@/modules/evaluations/interfaces/evaluations.repository.interface.js";
import type { IEvaluationsService } from "@/modules/evaluations/interfaces/evaluations.service.interface.js";
import {
	COMPARE_MAX,
	type Comparison,
	type CreateEvaluationBody,
	type ListEvaluationsQuery,
} from "@/modules/evaluations/schemas/index.js";
import {
	buildComparison,
	latestPerMode,
	optionOf,
	parseReport,
} from "./evaluations.compare.js";

// Painel lê a cada visita; só muda quando uma rodada de avaliação é gravada
export const EVALUATIONS_CACHE = "cache:evaluations";
const CACHE_TTL_SECONDS = 30;
// Rodada e relatório não mudam depois de gravados: cache longo por id, fora do grupo que `create` apaga
const IMMUTABLE_TTL_SECONDS = 7 * 24 * 60 * 60;
// shortcut: o modo padrão só olha as últimas 100 rodadas; um modo sem rodada nelas some do padrão (passar ids resolve)
const DEFAULT_SCAN = 100;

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

	/** Com ids: essas rodadas, na ordem pedida. Sem: a mais recente de cada modo, até 4. */
	async compare(ids?: string[]) {
		const storage = this.requireStorage();
		if (!ids)
			return this.cache.remember(
				EVALUATIONS_CACHE,
				"compare:default",
				CACHE_TTL_SECONDS,
				async () => (await this.build(storage, await this.latestModes())).data,
			);
		// A ordem dos ids é a das colunas (e desempata a ordem das perguntas): entra na chave como veio
		const key = `evaluation:compare:v2:${ids.join(",")}`;
		const hit = await this.cache.get<Comparison>(key);
		if (hit) return hit;
		const { data, complete } = await this.build(storage, await this.byIds(ids));
		if (complete) await this.cache.set(key, data, IMMUTABLE_TTL_SECONDS);
		return data;
	}

	/** A mais recente de cada modo (sem o teto de 4 do padrão), mais acertos primeiro; empate: a mais nova. */
	async compareOptions() {
		const storage = this.requireStorage();
		return this.cache.remember(
			EVALUATIONS_CACHE,
			"compare:options",
			CACHE_TTL_SECONDS,
			async () => {
				const { rows } = await this.repo.findAll({
					page: 1,
					limit: DEFAULT_SCAN,
				});
				if (rows.length === 0)
					throw new AppError(
						"Nenhuma avaliação registrada ainda.",
						404,
						"NOT_FOUND",
					);
				const latest = latestPerMode(rows, rows.length);
				const reports = await Promise.all(
					latest.map((row) => this.report(storage, row)),
				);
				const rate = (o: { pass: { ok: number; total: number } }) =>
					o.pass.total ? o.pass.ok / o.pass.total : 0;
				// Prova maior primeiro (25/25 de uma prova antiga não passa à frente de 53/55), depois o acerto;
				// sort é estável e `latest` já vem da mais nova para a mais antiga
				return latest
					.map((row, i) => optionOf(row, reports[i]))
					.sort(
						(a, b) => b.questionCount - a.questionCount || rate(b) - rate(a),
					);
			},
		);
	}

	private async build(storage: IStorage, rows: EvaluationRow[]) {
		const reports = await Promise.all(
			rows.map((row) => this.report(storage, row)),
		);
		return {
			data: buildComparison(
				rows.map((row, i) => ({ row, report: reports[i] })),
			),
			complete: reports.every((r) => r !== null),
		};
	}

	/** Só os campos que a comparação usa, por id. Ausente ou ilegível não fica em cache (pode ser falha passageira do R2). */
	private async report(storage: IStorage, row: EvaluationRow) {
		const key = `evaluation:report:${row.id}`;
		const hit = await this.cache.get<ReturnType<typeof parseReport>>(key);
		if (hit) return hit;
		const text = await storage.get(row.r2Key);
		if (text === null) {
			this.logger.warn({ id: row.id }, "Relatório da avaliação ausente no R2");
			return null;
		}
		let json: unknown;
		try {
			json = JSON.parse(text);
		} catch {
			this.logger.warn({ id: row.id }, "Relatório da avaliação ilegível");
			return null;
		}
		const report = parseReport(json);
		await this.cache.set(key, report, IMMUTABLE_TTL_SECONDS);
		return report;
	}

	private async byIds(ids: string[]) {
		const found = new Map(
			(await this.repo.findByIds(ids)).map((row) => [row.id, row]),
		);
		return ids.map((id) => {
			const row = found.get(id);
			if (!row) throw new NotFoundError("Evaluation", id);
			return row;
		});
	}

	private async latestModes() {
		const { rows } = await this.repo.findAll({ page: 1, limit: DEFAULT_SCAN });
		if (rows.length === 0)
			throw new AppError(
				"Nenhuma avaliação registrada ainda.",
				404,
				"NOT_FOUND",
			);
		return latestPerMode(rows, COMPARE_MAX);
	}
}
