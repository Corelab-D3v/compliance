import { AppError, NotFoundError } from "@/core/errors/index.js";
import type { IIncidentsService } from "@/modules/incidents/interfaces/incidents.service.interface.js";
import type { IInteractionsRepository } from "@/modules/interactions/interfaces/interactions.repository.interface.js";
import type { IInteractionsService } from "@/modules/interactions/interfaces/interactions.service.interface.js";
import type {
	CreateInteractionBody,
	ListInteractionsQuery,
	MetricsQuery,
	StatsQuery,
} from "@/modules/interactions/schemas/index.js";

const DAY = 86_400_000;
const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const addDays = (d: string, n: number) => iso(Date.parse(d) + n * DAY);
const todayInSaoPaulo = () =>
	new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(
		new Date(),
	);

/** Primeiro dia de cada balde de `from` a `to` (semana começa na segunda, como o date_trunc do Postgres). */
export function bucketStarts(from: string, to: string, bucket: "day" | "week") {
	let cur = from;
	if (bucket === "week")
		cur = addDays(from, -((new Date(from).getUTCDay() + 6) % 7));
	const out: string[] = [];
	for (; cur <= to; cur = addDays(cur, bucket === "week" ? 7 : 1))
		out.push(cur);
	return out;
}

/** Tira dado pessoal óbvio do texto da pergunta antes de mostrá-lo à equipe. */
export const maskPersonal = (q: string) =>
	q
		.replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, "[e-mail]")
		.replace(/\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b/g, "[CPF]");

// Sufixo numérico que a avaliação acrescenta para a pergunta não cair no cache, ex.: "(1733260000)"
const stripRunId = (q: string) => q.replace(/\s*\(\d{6,}\)\s*$/, "").trim();

/** Chave de agrupamento: sem acento, caixa, espaços repetidos nem pontuação nas pontas. */
export const normalizeQuestion = (q: string) =>
	stripRunId(q)
		.normalize("NFD")
		.replace(/\p{M}/gu, "")
		.toLowerCase()
		.replace(/\s+/g, " ")
		.replace(/^[\s\p{P}]+|[\s\p{P}]+$/gu, "");

/** As `n` perguntas mais repetidas (lista da mais nova para a mais velha), cada uma na forma original mais frequente, mascarada. */
export function topQuestions(questions: string[], n = 10) {
	const groups = new Map<
		string,
		{ count: number; forms: Map<string, number> }
	>();
	for (const raw of questions) {
		const text = stripRunId(maskPersonal(raw));
		const key = normalizeQuestion(text);
		if (!key) continue;
		const g = groups.get(key) ?? { count: 0, forms: new Map() };
		g.count++;
		g.forms.set(text, (g.forms.get(text) ?? 0) + 1);
		groups.set(key, g);
	}
	return [...groups.values()]
		.sort((a, b) => b.count - a.count)
		.slice(0, n)
		.map((g) => ({
			// Empate entre formas: fica a mais recente (primeira inserida)
			question: [...g.forms].sort((a, b) => b[1] - a[1])[0][0],
			count: g.count,
		}));
}

export class InteractionsService implements IInteractionsService {
	private repo: IInteractionsRepository;
	private incidents: IIncidentsService;
	constructor({
		interactionsRepository,
		incidentsService,
	}: {
		interactionsRepository: IInteractionsRepository;
		incidentsService: IIncidentsService;
	}) {
		this.repo = interactionsRepository;
		this.incidents = incidentsService;
	}

	async create(data: CreateInteractionBody, userId: string | null = null) {
		// Toda resposta "vou chamar alguém" abre um item na fila da pessoa de compliance
		const withHandoff = data.action === "abster_e_encaminhar";
		const { interaction, handoff } = await this.repo.create(
			{ ...data, userId },
			withHandoff,
		);
		// Manipulação barrada conta para a regra de ataque ao assistente; fora do caminho da resposta
		const ip = data.clientIp;
		if (data.action === "manter_fontes" && ip)
			// track grava, avalia as regras e nunca lança
			void this.incidents.track({
				ip,
				type: "manipulation",
				method: "POST",
				path: `/interaction/${interaction.id}`,
				status: 201,
			});
		return { ...interaction, handoffId: handoff?.id ?? null };
	}

	async list(query: ListInteractionsQuery) {
		const page = query.page ?? 1;
		const limit = query.limit ?? 20;
		const { rows, total } = await this.repo.findAll({
			page,
			limit,
			action: query.action,
			q: query.q,
			from: query.from,
			to: query.to,
		});
		return {
			data: rows,
			meta: { total, page, limit, totalPages: Math.ceil(total / limit) },
		};
	}

	async getById(id: string) {
		const interaction = await this.repo.findById(id);
		if (!interaction) throw new NotFoundError("Interaction", id);
		return interaction;
	}

	async stats(query: StatsQuery) {
		const [byAction, byStatus] = await Promise.all([
			this.repo.countByAction(query),
			this.repo.countHandoffsByStatus(),
		]);
		const actions = {
			responder: byAction.responder ?? 0,
			abster_e_encaminhar: byAction.abster_e_encaminhar ?? 0,
			manter_fontes: byAction.manter_fontes ?? 0,
		};
		// Conversa social ("oi") fica fora do total: não dilui a taxa de abstenção
		const total =
			actions.responder + actions.abster_e_encaminhar + actions.manter_fontes;
		return {
			total,
			byAction: { ...actions, conversar: byAction.conversar ?? 0 },
			abstentionRate: total ? actions.abster_e_encaminhar / total : null,
			handoffs: {
				pending: byStatus.pending ?? 0,
				in_progress: byStatus.in_progress ?? 0,
				resolved: byStatus.resolved ?? 0,
			},
		};
	}

	async metrics(query: MetricsQuery) {
		const bucket = query.bucket ?? "week";
		const to = query.to ?? todayInSaoPaulo();
		// Padrão: a semana de hoje e as 7 anteriores (desde uma segunda) ou 30 dias até hoje
		const from =
			query.from ??
			(bucket === "week"
				? addDays(bucketStarts(to, to, "week")[0], -49)
				: addDays(to, -29));
		if (from > to || Date.parse(to) - Date.parse(from) > 366 * DAY)
			throw new AppError(
				"Período inválido: from antes de to e no máximo 366 dias",
				400,
				"VALIDATION_ERROR",
			);
		const { buckets, latency, models, handoffQuestions } =
			await this.repo.metrics({ from, to, bucket });

		const byStart = new Map(buckets.map((b) => [b.start, b]));
		const series = bucketStarts(from, to, bucket).map((start) => {
			const b = byStart.get(start);
			const responder = b?.responder ?? 0;
			const abster_e_encaminhar = b?.abster_e_encaminhar ?? 0;
			const manter_fontes = b?.manter_fontes ?? 0;
			return {
				start,
				total: responder + abster_e_encaminhar + manter_fontes,
				responder,
				abster_e_encaminhar,
				manter_fontes,
				conversar: b?.conversar ?? 0,
				latencyP50: b?.latencyP50 ?? null,
			};
		});
		const sum = (
			k: "responder" | "abster_e_encaminhar" | "manter_fontes" | "conversar",
		) => series.reduce((acc, b) => acc + b[k], 0);
		const responder = sum("responder");
		const abster_e_encaminhar = sum("abster_e_encaminhar");
		const manter_fontes = sum("manter_fontes");
		// Conversa social ("oi") fica fora do total, como em stats
		const total = responder + abster_e_encaminhar + manter_fontes;
		return {
			from,
			to,
			bucket,
			totals: {
				total,
				responder,
				abster_e_encaminhar,
				manter_fontes,
				conversar: sum("conversar"),
				abstentionRate: total ? abster_e_encaminhar / total : null,
				latency,
			},
			series,
			models,
			topHandoffs: topQuestions(handoffQuestions),
		};
	}
}
