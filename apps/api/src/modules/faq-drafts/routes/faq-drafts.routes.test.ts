import { asValue } from "awilix";
import Fastify, { type FastifyInstance } from "fastify";
import {
	serializerCompiler,
	validatorCompiler,
} from "fastify-type-provider-zod";
import {
	afterAll,
	beforeAll,
	beforeEach,
	describe,
	expect,
	it,
	vi,
} from "vitest";
import { container } from "@/core/di/container.js";
import errorHandlerPlugin from "@/infra/plugins/error-handler.plugin.js";
import { FaqDraftsController } from "@/modules/faq-drafts/controllers/faq-drafts.controller.js";
import type { IFaqDraftsService } from "@/modules/faq-drafts/interfaces/faq-drafts.service.interface.js";
import { ADMIN, registerFakeAuth, USER } from "@/testing/fake-auth.js";
import { faqDraftsRoutes } from "./index.js";

const KEY = "test-internal-key-0123456789abcdef";
const id = "0b6f3a52-6a3f-4f1e-9d0e-2f3a1c7b9e11";
const now = new Date("2026-12-04T12:00:00Z");
const draft = {
	id,
	handoffId: null,
	question: "Qual o prazo de liquidação?",
	answer: "D+2, pela prática da equipe.",
	status: "rascunho",
	item: null,
	documentId: null,
	personalData: [],
	createdAt: now,
	updatedAt: now,
};

describe("faq-drafts routes", () => {
	let fastify: FastifyInstance;
	const service = {
		list: vi.fn(),
		create: vi.fn(),
		update: vi.fn(),
		publish: vi.fn(),
	};

	beforeAll(async () => {
		container.register({
			faqDraftsController: asValue(
				new FaqDraftsController({
					faqDraftsService: service as unknown as IFaqDraftsService,
				}),
			),
		});
		fastify = Fastify();
		fastify.setValidatorCompiler(validatorCompiler);
		fastify.setSerializerCompiler(serializerCompiler);
		await fastify.register(errorHandlerPlugin);
		await registerFakeAuth(fastify);
		await fastify.register(faqDraftsRoutes, { prefix: "/faq-draft" });
		await fastify.ready();
	});
	afterAll(() => fastify.close());
	beforeEach(() => vi.resetAllMocks());

	it("lista é pública (modo leitura)", async () => {
		service.list.mockResolvedValue([draft]);
		const res = await fastify.inject({ url: "/faq-draft" });
		expect(res.statusCode).toBe(200);
		expect(res.json().data[0]).toMatchObject({ status: "rascunho" });
	});

	it("propor, editar e aprovar são da equipe: 401 sem token, 403 sem a claim", async () => {
		const calls = [
			{
				method: "POST" as const,
				url: "/faq-draft",
				payload: { question: "Pergunta?", answer: "Resposta." },
			},
			{
				method: "PATCH" as const,
				url: `/faq-draft/${id}`,
				payload: { status: "descartado" },
			},
			{
				method: "POST" as const,
				url: "/faq-draft/publish",
				payload: { ids: [id] },
			},
		];
		for (const call of calls) {
			const anon = await fastify.inject({
				...call,
				headers: { "x-internal-key": KEY },
			});
			expect(anon.statusCode).toBe(401);
			const user = await fastify.inject({
				...call,
				headers: { "x-internal-key": KEY, ...USER },
			});
			expect(user.statusCode).toBe(403);
		}
		expect(service.create).not.toHaveBeenCalled();
		expect(service.update).not.toHaveBeenCalled();
		expect(service.publish).not.toHaveBeenCalled();
	});

	it("admin propõe: 201 com o autor = uid do token", async () => {
		service.create.mockResolvedValue(draft);
		const res = await fastify.inject({
			method: "POST",
			url: "/faq-draft",
			headers: ADMIN,
			payload: { handoffId: id, question: "  Qual o prazo?  ", answer: "D+2." },
		});
		expect(res.statusCode).toBe(201);
		expect(service.create).toHaveBeenCalledWith(
			{ handoffId: id, question: "Qual o prazo?", answer: "D+2." },
			"admin-1",
		);
	});

	it("PATCH vazio ou com status aprovado é 400 (aprovar só publicando)", async () => {
		for (const payload of [{}, { status: "aprovado" }]) {
			const res = await fastify.inject({
				method: "PATCH",
				url: `/faq-draft/${id}`,
				headers: ADMIN,
				payload,
			});
			expect(res.statusCode).toBe(400);
		}
		expect(service.update).not.toHaveBeenCalled();
	});

	it("aprovar exige também a chave interna (escreve no corpus)", async () => {
		const noKey = await fastify.inject({
			method: "POST",
			url: "/faq-draft/publish",
			headers: ADMIN,
			payload: { ids: [id] },
		});
		expect(noKey.statusCode).toBe(401);
		expect(service.publish).not.toHaveBeenCalled();

		service.publish.mockResolvedValue({
			document: {
				id: "1b6f3a52-6a3f-4f1e-9d0e-2f3a1c7b9e11",
				filename: "faq-v1.2.md",
				title: "Perguntas frequentes — FICTÍCIO",
				version: "1.2",
				validFrom: "2026-12-04",
				validTo: null,
				format: "md",
				sizeBytes: 10,
				sha256: "x",
				active: true,
				uploadedIp: null,
				createdAt: now,
				deactivatedAt: null,
			},
			drafts: [{ ...draft, status: "aprovado", item: "4.10" }],
		});
		const res = await fastify.inject({
			method: "POST",
			url: "/faq-draft/publish",
			headers: { "x-internal-key": KEY, ...ADMIN },
			payload: { ids: [id] },
		});
		expect(res.statusCode).toBe(201);
		expect(res.json()).toMatchObject({
			document: { version: "1.2" },
			drafts: [{ item: "4.10" }],
		});
		expect(service.publish).toHaveBeenCalledWith(
			[id],
			"admin-1",
			expect.any(String),
		);
	});
});
