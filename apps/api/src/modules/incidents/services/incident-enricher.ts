import type { FastifyBaseLogger } from "fastify";
import type {
	AiSummary,
	IIncidentSummarizer,
} from "@/infra/assistant/incident-summarizer.js";
import type { Incident } from "@/infra/db/schema/index.js";
import type { IMailer } from "@/infra/mail/resend.js";
import type { IIncidentsRepository } from "@/modules/incidents/interfaces/incidents.repository.interface.js";
import type { IIncidentEnricher } from "@/modules/incidents/interfaces/incidents.service.interface.js";
import { RULES } from "./rules.js";
import { WindowCounter } from "./window-counter.js";

// Teto global: muitos IPs (um /64 IPv6) abririam um incidente cada, e cada um gastaria IA e e-mail
const MAX_PER_HOUR = 10;
// A amostra tem paths escolhidos por quem atacou: um link no texto da IA chegaria clicável no e-mail
const HAS_URL = /https?:\/\/|www\./i;

const titleOf = (rule: Incident["rule"]) =>
	Object.values(RULES).find((r) => r.rule === rule)?.title ?? rule;

/** Resumo da IA (se vier) e depois um e-mail, uma única vez por incidente. Cada passo falha sozinho; nunca lança. */
export class IncidentEnricher implements IIncidentEnricher {
	private summarizer: IIncidentSummarizer;
	private mailer: IMailer;
	private repo: IIncidentsRepository;
	private to: string;
	private logger: FastifyBaseLogger;
	private perHour = new WindowCounter({ windowMs: 60 * 60_000, maxKeys: 1 });
	constructor({
		incidentSummarizer,
		mailer,
		incidentsRepository,
		alertEmailTo,
		logger,
	}: {
		incidentSummarizer: IIncidentSummarizer;
		mailer: IMailer;
		incidentsRepository: IIncidentsRepository;
		alertEmailTo: string;
		logger: FastifyBaseLogger;
	}) {
		this.summarizer = incidentSummarizer;
		this.mailer = mailer;
		this.repo = incidentsRepository;
		this.to = alertEmailTo;
		this.logger = logger;
	}

	async enrich(incident: Incident) {
		const n = this.perHour.hit("all");
		if (n > MAX_PER_HOUR) {
			if (n === MAX_PER_HOUR + 1)
				this.logger.warn(
					`teto de ${MAX_PER_HOUR} incidentes por hora com IA e e-mail atingido; os próximos ficam só com o texto padrão`,
				);
			return;
		}
		let text: AiSummary = incident;
		try {
			const ai = await this.summarizer.summarize(incident);
			if (ai && HAS_URL.test(Object.values(ai).join(" "))) {
				this.logger.warn(
					"resumo da IA com link descartado; fica o texto padrão",
				);
			} else if (ai) {
				text = ai;
				// Grava antes do e-mail: falha no envio não perde o resumo
				await this.repo.update(incident.id, { ...ai, aiGenerated: true });
			}
		} catch (err) {
			this.logger.error(err, "falha ao gravar o resumo do incidente");
		}

		try {
			const sent = await this.mailer.send({
				to: this.to,
				subject: `[Compliance] Incidente: ${titleOf(incident.rule)} (${incident.ip})`,
				text: [
					`O que aconteceu: ${text.summary}`,
					`Onde olhar: ${text.whereToLook}`,
					`Ação imediata: ${text.immediateAction}`,
					`IP: ${incident.ip}`,
					`Detalhes: GET /incidents/${incident.id} na API.`,
				].join("\n\n"),
			});
			if (sent) await this.repo.update(incident.id, { emailedAt: new Date() });
		} catch (err) {
			this.logger.error(err, "falha ao avisar o incidente por e-mail");
		}
	}
}
