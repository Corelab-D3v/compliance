import { randomUUID } from "node:crypto";
import type { FastifyBaseLogger } from "fastify";
import { NotFoundError } from "@/core/errors/index.js";
import type { Incident, SecurityEventType } from "@/infra/db/schema/index.js";
import type { IIncidentsRepository } from "@/modules/incidents/interfaces/incidents.repository.interface.js";
import type {
	IIncidentEnricher,
	IIncidentsService,
} from "@/modules/incidents/interfaces/incidents.service.interface.js";
import type {
	ISecurityEventsRepository,
	SecurityEventInput,
} from "@/modules/incidents/interfaces/security-events.repository.interface.js";
import type {
	ListIncidentsQuery,
	UpdateIncidentBody,
} from "@/modules/incidents/schemas/index.js";
import { maskIp } from "@/shared/mask-ip.js";
import { RULES } from "./rules.js";
import { WindowCounter } from "./window-counter.js";

const WINDOW_MS = 60_000;
const DEDUP_MS = 10 * 60_000;
const SAMPLE_SIZE = 20;
const RETENTION_MS = 7 * 24 * 60 * 60_000;
// Acima dos limiares das regras (máx. 20): o resto do minuto não muda nada e só pesaria no banco
const MAX_EVENTS_PER_KEY = 30;

export class IncidentsService implements IIncidentsService {
	private events: ISecurityEventsRepository;
	private repo: IIncidentsRepository;
	private enricher: IIncidentEnricher;
	private logger: FastifyBaseLogger;
	private perKey = new WindowCounter({ windowMs: WINDOW_MS, maxKeys: 10_000 });
	constructor({
		securityEventsRepository,
		incidentsRepository,
		incidentEnricher,
		logger,
	}: {
		securityEventsRepository: ISecurityEventsRepository;
		incidentsRepository: IIncidentsRepository;
		incidentEnricher: IIncidentEnricher;
		logger: FastifyBaseLogger;
	}) {
		this.events = securityEventsRepository;
		this.repo = incidentsRepository;
		this.enricher = incidentEnricher;
		this.logger = logger;
	}

	async track(event: SecurityEventInput) {
		if (this.perKey.hit(`${event.type}:${event.ip}`) > MAX_EVENTS_PER_KEY)
			return;
		try {
			// Grava antes de contar, senão a contagem perde o evento atual
			await this.events.record(event);
			await this.evaluate(event.ip, event.type);
		} catch (err) {
			this.logger.error(err, "falha ao registrar evento de segurança");
		}
	}

	async purgeOldEvents() {
		try {
			await this.events.deleteOlderThan(new Date(Date.now() - RETENTION_MS));
		} catch (err) {
			this.logger.error(err, "falha ao apagar eventos de segurança antigos");
		}
	}

	async evaluate(ip: string, type: SecurityEventType) {
		const { rule, threshold, fallback } = RULES[type];
		const windowEnd = new Date();
		const windowStart = new Date(windowEnd.getTime() - WINDOW_MS);
		const count = await this.events.countSince(ip, type, windowStart);
		if (count < threshold) return null;

		const sample = await this.events.sample(ip, type, windowStart, SAMPLE_SIZE);
		// Id gerado aqui para o texto padrão já apontar para o incidente
		const id = randomUUID();
		const created = await this.repo.createIfNoRecent(
			{
				id,
				rule,
				ip,
				eventCount: count,
				windowStart,
				windowEnd,
				sample: sample.map((e) => ({
					createdAt: e.createdAt.toISOString(),
					type: e.type,
					method: e.method,
					path: e.path,
					status: e.status,
				})),
				// Texto exibido no painel aberto: sem o IP completo
				...fallback({ ip: maskIp(ip), count, id }),
				aiGenerated: false,
			},
			new Date(windowEnd.getTime() - DEDUP_MS),
		);
		if (created) this.enrichInBackground(created);
		return created;
	}

	private enrichInBackground(incident: Incident) {
		Promise.resolve()
			.then(() => this.enricher.enrich(incident))
			.catch((err) => this.logger.error(err, "falha ao completar o incidente"));
	}

	async list(query: ListIncidentsQuery) {
		const page = query.page ?? 1;
		const limit = query.limit ?? 20;
		const { rows, total } = await this.repo.findAll({
			page,
			limit,
			status: query.status,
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
		const incident = await this.repo.findById(id);
		if (!incident) throw new NotFoundError("Incident", id);
		return incident;
	}

	async update(id: string, data: UpdateIncidentBody, by: string) {
		const incident = await this.repo.updateStatus(id, data.status, by);
		if (!incident) throw new NotFoundError("Incident", id);
		return incident;
	}
}
