import type { FastifyBaseLogger } from "fastify";
import {
	afterAll,
	afterEach,
	beforeAll,
	describe,
	expect,
	it,
	vi,
} from "vitest";
import type { Incident, NewIncident } from "@/infra/db/schema/index.js";
import type { IIncidentsRepository } from "@/modules/incidents/interfaces/incidents.repository.interface.js";
import type { ISecurityEventsRepository } from "@/modules/incidents/interfaces/security-events.repository.interface.js";
import { IncidentsService } from "./incidents.service.js";

const NOW = new Date("2026-11-29T12:00:00Z");
const event = (i: number) => ({
	id: `e${i}`,
	createdAt: new Date(NOW.getTime() - i * 1000),
	ip: "203.0.113.9",
	type: "not_found" as const,
	method: "GET",
	path: `/wp-admin/${i}`,
	status: 404,
});

beforeAll(() => {
	vi.useFakeTimers({ toFake: ["Date"] });
	vi.setSystemTime(NOW);
});
afterEach(() => vi.setSystemTime(NOW));
afterAll(() => vi.useRealTimers());

const setup = (count: number) => {
	const securityEventsRepository = {
		record: vi.fn(async () => {}),
		deleteOlderThan: vi.fn(async () => {}),
		countSince: vi.fn(async () => count),
		sample: vi.fn(async () => [event(1), event(2)]),
	};
	const incidentsRepository = {
		createIfNoRecent: vi.fn(
			async (row: NewIncident, _since: Date) => ({ ...row }) as Incident,
		),
	};
	const incidentEnricher = { enrich: vi.fn(() => new Promise<void>(() => {})) };
	const logger = { error: vi.fn() } as unknown as FastifyBaseLogger;
	const service = new IncidentsService({
		securityEventsRepository:
			securityEventsRepository as unknown as ISecurityEventsRepository,
		incidentsRepository: incidentsRepository as unknown as IIncidentsRepository,
		incidentEnricher,
		logger,
	});
	return {
		service,
		securityEventsRepository,
		incidentsRepository,
		incidentEnricher,
		logger,
	};
};

describe("IncidentsService.evaluate", () => {
	it("abaixo do limiar não abre", async () => {
		const { service, incidentsRepository, securityEventsRepository } =
			setup(19);
		expect(await service.evaluate("203.0.113.9", "not_found")).toBeNull();
		expect(securityEventsRepository.countSince).toHaveBeenCalledWith(
			"203.0.113.9",
			"not_found",
			new Date(NOW.getTime() - 60_000),
		);
		expect(incidentsRepository.createIfNoRecent).not.toHaveBeenCalled();
	});

	it("no limiar abre com amostra e texto padrão", async () => {
		const { service, incidentsRepository, securityEventsRepository } =
			setup(20);
		const created = await service.evaluate("203.0.113.9", "not_found");
		expect(securityEventsRepository.sample).toHaveBeenCalledWith(
			"203.0.113.9",
			"not_found",
			new Date(NOW.getTime() - 60_000),
			20,
		);
		const [row, since] = incidentsRepository.createIfNoRecent.mock.calls[0];
		expect(since).toEqual(new Date(NOW.getTime() - 10 * 60_000));
		expect(row).toMatchObject({
			rule: "varredura",
			ip: "203.0.113.9",
			eventCount: 20,
			windowStart: new Date(NOW.getTime() - 60_000),
			windowEnd: NOW,
			aiGenerated: false,
			sample: [
				{
					createdAt: new Date(NOW.getTime() - 1000).toISOString(),
					type: "not_found",
					method: "GET",
					path: "/wp-admin/1",
					status: 404,
				},
				expect.objectContaining({ path: "/wp-admin/2" }),
			],
		});
		expect(row.ip).toBe("203.0.113.9");
		expect(row.summary).toContain("203.0.113.x");
		expect(
			JSON.stringify([row.summary, row.whereToLook, row.immediateAction]),
		).not.toContain("203.0.113.9");
		expect(row.whereToLook).toContain(`GET /incidents/${row.id}`);
		expect(created?.id).toBe(row.id);
	});

	it("incidente recente da mesma regra e IP não abre outro", async () => {
		const { service, incidentsRepository, incidentEnricher } = setup(50);
		incidentsRepository.createIfNoRecent.mockResolvedValue(null as never);
		expect(await service.evaluate("203.0.113.9", "not_found")).toBeNull();
		expect(incidentEnricher.enrich).not.toHaveBeenCalled();
	});

	it("cria e chama o enricher sem esperar", async () => {
		const { service, incidentEnricher } = setup(3);
		// enrich nunca resolve: se o evaluate esperasse, o teste travaria
		const created = await service.evaluate("203.0.113.9", "manipulation");
		expect(created?.rule).toBe("ataque_assistente");
		expect(incidentEnricher.enrich).toHaveBeenCalledWith(created);
	});
});

describe("IncidentsService.track", () => {
	it("grava antes de avaliar e nunca lança", async () => {
		const { service, securityEventsRepository, logger } = setup(0);
		const e = {
			ip: "203.0.113.9",
			type: "bad_key" as const,
			method: "POST",
			path: "/interactions",
			status: 401,
		};
		await service.track(e);
		expect(securityEventsRepository.record).toHaveBeenCalledWith(e);
		expect(
			securityEventsRepository.record.mock.invocationCallOrder[0],
		).toBeLessThan(
			securityEventsRepository.countSince.mock.invocationCallOrder[0],
		);

		securityEventsRepository.record.mockRejectedValue(new Error("banco fora"));
		await expect(service.track(e)).resolves.toBeUndefined();
		expect(logger.error).toHaveBeenCalled();
	});
});

describe("IncidentsService.track: limite por tipo e IP", () => {
	const e = (ip: string) => ({
		ip,
		type: "not_found" as const,
		method: "GET",
		path: "/x",
		status: 404,
	});

	it("grava no máximo 30 eventos por tipo e IP por minuto; outro IP não é afetado", async () => {
		const { service, securityEventsRepository } = setup(0);
		for (let i = 0; i < 100; i++) await service.track(e("203.0.113.9"));
		expect(securityEventsRepository.record).toHaveBeenCalledTimes(30);
		expect(securityEventsRepository.countSince).toHaveBeenCalledTimes(30);

		await service.track(e("198.51.100.7"));
		expect(securityEventsRepository.record).toHaveBeenCalledTimes(31);
		await service.track({ ...e("203.0.113.9"), type: "bad_key" });
		expect(securityEventsRepository.record).toHaveBeenCalledTimes(32);
	});

	it("janela vencida libera de novo", async () => {
		const { service, securityEventsRepository } = setup(0);
		for (let i = 0; i < 31; i++) await service.track(e("203.0.113.9"));
		expect(securityEventsRepository.record).toHaveBeenCalledTimes(30);
		vi.setSystemTime(NOW.getTime() + 60_000);
		await service.track(e("203.0.113.9"));
		expect(securityEventsRepository.record).toHaveBeenCalledTimes(31);
	});
});

describe("IncidentsService.purgeOldEvents", () => {
	it("apaga eventos anteriores a now − 7 dias e nunca lança", async () => {
		const { service, securityEventsRepository, logger } = setup(0);
		await service.purgeOldEvents();
		expect(securityEventsRepository.deleteOlderThan).toHaveBeenCalledWith(
			new Date(NOW.getTime() - 7 * 24 * 60 * 60_000),
		);

		securityEventsRepository.deleteOlderThan.mockRejectedValue(
			new Error("banco fora"),
		);
		await expect(service.purgeOldEvents()).resolves.toBeUndefined();
		expect(logger.error).toHaveBeenCalled();
	});
});
