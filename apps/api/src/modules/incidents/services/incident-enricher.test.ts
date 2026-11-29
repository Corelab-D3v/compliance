import type { FastifyBaseLogger } from "fastify";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Incident } from "@/infra/db/schema/index.js";
import type { IIncidentsRepository } from "@/modules/incidents/interfaces/incidents.repository.interface.js";
import { IncidentEnricher } from "./incident-enricher.js";

const incident = {
	id: "inc-1",
	rule: "varredura",
	ip: "203.0.113.9",
	eventCount: 25,
	summary: "Texto padrão do resumo.",
	whereToLook: "GET /incidents/inc-1 e os logs da API",
	immediateAction: "Bloquear o IP no proxy se continuar.",
	aiGenerated: false,
	emailedAt: null,
} as unknown as Incident;

const ai = {
	summary: "Resumo da IA.",
	whereToLook: "Onde olhar segundo a IA.",
	immediateAction: "Ação da IA.",
};

const setup = (opts: {
	summary: typeof ai | null | Error;
	sent: boolean | Error;
}) => {
	const incidentSummarizer = {
		summarize: vi.fn(async () => {
			if (opts.summary instanceof Error) throw opts.summary;
			return opts.summary;
		}),
	};
	const mailer = {
		send: vi.fn(async () => {
			if (opts.sent instanceof Error) throw opts.sent;
			return opts.sent;
		}),
	};
	const incidentsRepository = { update: vi.fn(async () => incident) };
	const logger = {
		error: vi.fn(),
		warn: vi.fn(),
	} as unknown as FastifyBaseLogger;
	const enricher = new IncidentEnricher({
		incidentSummarizer,
		mailer,
		incidentsRepository: incidentsRepository as unknown as IIncidentsRepository,
		alertEmailTo: "time@example.com",
		logger,
	});
	return { enricher, incidentSummarizer, mailer, incidentsRepository, logger };
};

describe("IncidentEnricher.enrich", () => {
	it("IA respondeu: grava resumo e manda e-mail", async () => {
		const { enricher, mailer, incidentsRepository } = setup({
			summary: ai,
			sent: true,
		});
		await enricher.enrich(incident);
		expect(incidentsRepository.update).toHaveBeenNthCalledWith(1, "inc-1", {
			...ai,
			aiGenerated: true,
		});
		const [mail] = mailer.send.mock.calls[0] as unknown as [
			{ to: string; subject: string; text: string },
		];
		expect(mail.to).toBe("time@example.com");
		expect(mail.subject).toBe(
			"[Compliance] Incidente: Varredura de rotas (203.0.113.9)",
		);
		expect(mail.text).toContain("Resumo da IA.");
		expect(mail.text).toContain("Onde olhar segundo a IA.");
		expect(mail.text).toContain("Ação da IA.");
		expect(mail.text).toContain("GET /incidents/inc-1");
		expect(mail.text.split("\n")).toContain("IP: 203.0.113.9");
		expect(incidentsRepository.update).toHaveBeenNthCalledWith(2, "inc-1", {
			emailedAt: expect.any(Date),
		});
	});

	it("IA fora: mantém texto padrão, aiGenerated false, ainda manda e-mail", async () => {
		for (const summary of [null, new Error("rede")]) {
			const { enricher, mailer, incidentsRepository } = setup({
				summary,
				sent: true,
			});
			await enricher.enrich(incident);
			expect(incidentsRepository.update).not.toHaveBeenCalledWith(
				"inc-1",
				expect.objectContaining({ aiGenerated: true }),
			);
			const [mail] = mailer.send.mock.calls[0] as unknown as [{ text: string }];
			expect(mail.text).toContain("Texto padrão do resumo.");
			expect(incidentsRepository.update).toHaveBeenCalledWith("inc-1", {
				emailedAt: expect.any(Date),
			});
		}
	});

	it("IA com URL em qualquer campo: descarta e fica o texto padrão", async () => {
		for (const bad of [
			{ ...ai, immediateAction: "Acesse https://evil.example/fix agora." },
			{ ...ai, summary: "Veja HTTP://evil.example" },
			{ ...ai, whereToLook: "WWW.evil.example" },
		]) {
			const { enricher, mailer, incidentsRepository } = setup({
				summary: bad,
				sent: true,
			});
			await enricher.enrich(incident);
			expect(incidentsRepository.update).not.toHaveBeenCalledWith(
				"inc-1",
				expect.objectContaining({ aiGenerated: true }),
			);
			const [mail] = mailer.send.mock.calls[0] as unknown as [{ text: string }];
			expect(mail.text).toContain("Texto padrão do resumo.");
			expect(mail.text).not.toMatch(/evil/);
		}
	});

	it("e-mail falhou: emailedAt nulo, sem retentativa", async () => {
		for (const sent of [false, new Error("rede")]) {
			const { enricher, mailer, incidentsRepository } = setup({
				summary: ai,
				sent,
			});
			await expect(enricher.enrich(incident)).resolves.toBeUndefined();
			expect(mailer.send).toHaveBeenCalledTimes(1);
			expect(incidentsRepository.update).toHaveBeenCalledTimes(1);
			expect(incidentsRepository.update).not.toHaveBeenCalledWith(
				"inc-1",
				expect.objectContaining({ emailedAt: expect.anything() }),
			);
		}
	});

	it("falha ao gravar o resumo não impede o e-mail e não lança", async () => {
		const { enricher, mailer, incidentsRepository } = setup({
			summary: ai,
			sent: true,
		});
		incidentsRepository.update.mockRejectedValue(new Error("db"));
		await expect(enricher.enrich(incident)).resolves.toBeUndefined();
		expect(mailer.send).toHaveBeenCalledTimes(1);
	});
});

describe("IncidentEnricher: teto por hora", () => {
	afterEach(() => vi.useRealTimers());

	it("no máximo 10 por hora; acima disso fica o texto padrão e avisa uma vez", async () => {
		vi.useFakeTimers({ toFake: ["Date"] });
		const {
			enricher,
			incidentSummarizer,
			mailer,
			incidentsRepository,
			logger,
		} = setup({ summary: ai, sent: true });
		for (let i = 0; i < 12; i++) await enricher.enrich(incident);
		expect(incidentSummarizer.summarize).toHaveBeenCalledTimes(10);
		expect(mailer.send).toHaveBeenCalledTimes(10);
		expect(incidentsRepository.update).toHaveBeenCalledTimes(20);
		expect(logger.warn).toHaveBeenCalledTimes(1);

		vi.advanceTimersByTime(60 * 60_000);
		await enricher.enrich(incident);
		expect(incidentSummarizer.summarize).toHaveBeenCalledTimes(11);
		expect(mailer.send).toHaveBeenCalledTimes(11);
	});
});
