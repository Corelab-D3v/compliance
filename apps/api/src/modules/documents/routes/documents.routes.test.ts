import multipart from "@fastify/multipart";
import rateLimit from "@fastify/rate-limit";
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
import { UnprocessableError } from "@/core/errors/index.js";
import errorHandlerPlugin from "@/infra/plugins/error-handler.plugin.js";
import { DocumentsController } from "@/modules/documents/controllers/documents.controller.js";
import type { IDocumentsService } from "@/modules/documents/interfaces/documents.service.interface.js";
import { ADMIN, registerFakeAuth } from "@/testing/fake-auth.js";
import { documentsRoutes } from "./index.js";

const KEY = "test-internal-key-0123456789abcdef";
// Chave interna (servidor do site) + login de admin
const auth = { "x-internal-key": KEY, ...ADMIN };
const id = "0b6f3a52-6a3f-4f1e-9d0e-2f3a1c7b9e11";
const row = {
	id,
	filename: "regulamento-v3.md",
	title: "Regulamento — FICTÍCIO",
	version: "3.0",
	validFrom: "2026-12-01",
	validTo: null,
	format: "md",
	text: "…",
	sha256: "a".repeat(64),
	sizeBytes: 120,
	r2Key: "documents/a.md",
	active: true,
	uploadedIp: "200.1.2.3",
	createdAt: new Date("2026-11-28T12:00:00Z"),
	deactivatedAt: null,
};

const form = (filename: string, content: string) => {
	const boundary = "----b";
	return {
		payload: `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${filename}"\r\nContent-Type: application/octet-stream\r\n\r\n${content}\r\n--${boundary}--\r\n`,
		headers: {
			"content-type": `multipart/form-data; boundary=${boundary}`,
			...auth,
		},
	};
};

describe("documents routes", () => {
	let fastify: FastifyInstance;
	const service = {
		upload: vi.fn(),
		list: vi.fn(),
		getById: vi.fn(),
		corpus: vi.fn(),
		downloadUrl: vi.fn(),
		setActive: vi.fn(),
	};

	beforeAll(async () => {
		container.register({
			documentsController: asValue(
				new DocumentsController({
					documentsService: service as unknown as IDocumentsService,
				}),
			),
		});
		fastify = Fastify();
		fastify.setValidatorCompiler(validatorCompiler);
		fastify.setSerializerCompiler(serializerCompiler);
		await fastify.register(rateLimit, { max: 100, timeWindow: "1 minute" });
		await fastify.register(multipart, {
			limits: { fileSize: 10 * 1024 * 1024, files: 1 },
		});
		await fastify.register(errorHandlerPlugin);
		await registerFakeAuth(fastify);
		await fastify.register(documentsRoutes, { prefix: "/document" });
		await fastify.ready();
	});
	afterAll(() => fastify.close());
	beforeEach(() => vi.resetAllMocks());

	it("upload multipart devolve 201 com o documento e repassa nome, conteúdo e IP", async () => {
		service.upload.mockResolvedValue({ document: row, created: true });
		const res = await fastify.inject({
			method: "POST",
			url: "/document",
			remoteAddress: "10.1.1.1",
			...form("regulamento-v3.md", "# x"),
		});
		expect(res.statusCode).toBe(201);
		expect(res.json()).toMatchObject({ id, version: "3.0", validTo: null });
		expect(res.json().text).toBeUndefined();
		const arg = service.upload.mock.calls[0][0];
		expect(arg).toMatchObject({
			filename: "regulamento-v3.md",
			ip: "10.1.1.1",
		});
		expect(arg.buffer.toString()).toBe("# x");
	});

	it("mesmo arquivo de novo devolve 200", async () => {
		service.upload.mockResolvedValue({ document: row, created: false });
		const res = await fastify.inject({
			method: "POST",
			url: "/document",
			remoteAddress: "10.1.1.2",
			...form("regulamento-v3.md", "# x"),
		});
		expect(res.statusCode).toBe(200);
	});

	it("erro de validação do service vira 422 com o motivo", async () => {
		service.upload.mockRejectedValue(
			new UnprocessableError("Envie um arquivo .md ou .pdf."),
		);
		const res = await fastify.inject({
			method: "POST",
			url: "/document",
			remoteAddress: "10.1.1.3",
			...form("virus.exe", "MZ"),
		});
		expect(res.statusCode).toBe(422);
		expect(res.json().message).toBe("Envie um arquivo .md ou .pdf.");
	});

	it("sem arquivo é 400", async () => {
		const res = await fastify.inject({
			method: "POST",
			url: "/document",
			remoteAddress: "10.1.1.4",
			payload: "--b--\r\n",
			headers: { "content-type": "multipart/form-data; boundary=b", ...auth },
		});
		expect(res.statusCode).toBe(400);
	});

	it("6º upload no mesmo minuto do mesmo IP é 429", async () => {
		service.upload.mockResolvedValue({ document: row, created: false });
		const codes: number[] = [];
		for (let i = 0; i < 6; i++)
			codes.push(
				(
					await fastify.inject({
						method: "POST",
						url: "/document",
						remoteAddress: "10.9.9.9",
						...form("a.md", "# x"),
					})
				).statusCode,
			);
		expect(codes.slice(0, 5)).toEqual([200, 200, 200, 200, 200]);
		expect(codes[5]).toBe(429);
	});

	it("GET /document/corpus devolve o texto e não cai em /:id", async () => {
		service.corpus.mockResolvedValue([
			{
				filename: "a.md",
				title: "T — FICTÍCIO",
				version: "1.0",
				validFrom: "2026-01-01",
				validTo: null,
				text: "# T",
			},
		]);
		const res = await fastify.inject({ url: "/document/corpus" });
		expect(res.statusCode).toBe(200);
		expect(res.json().data[0].text).toBe("# T");
		expect(service.getById).not.toHaveBeenCalled();
	});

	it("lista com filtro active convertido", async () => {
		service.list.mockResolvedValue({
			data: [row],
			meta: { total: 1, page: 1, limit: 20, totalPages: 1 },
		});
		const res = await fastify.inject({ url: "/document?active=false" });
		expect(res.statusCode).toBe(200);
		expect(service.list).toHaveBeenCalledWith({
			active: false,
			page: 1,
			limit: 20,
		});
	});

	it("download redireciona para a URL assinada", async () => {
		service.downloadUrl.mockResolvedValue("https://r2.example/signed");
		const res = await fastify.inject({ url: `/document/${id}/download` });
		expect(res.statusCode).toBe(302);
		expect(res.headers.location).toBe("https://r2.example/signed");
	});

	it("PATCH valida o corpo e desativa", async () => {
		expect(
			(
				await fastify.inject({
					method: "PATCH",
					url: `/document/${id}`,
					headers: auth,
					payload: { active: "x" },
				})
			).statusCode,
		).toBe(400);
		service.setActive.mockResolvedValue({
			...row,
			active: false,
			deactivatedAt: new Date(),
			uploadedBy: "admin-1",
			updatedBy: "admin-1",
		});
		const res = await fastify.inject({
			method: "PATCH",
			url: `/document/${id}`,
			headers: auth,
			payload: { active: false },
		});
		expect(res.statusCode).toBe(200);
		expect(service.setActive).toHaveBeenCalledWith(id, false, "admin-1");
		// Auditoria interna: o uid do admin não sai na rota pública
		expect(res.body).not.toContain("admin-1");
	});

	it("POST sem chave ou com chave errada é 401 e não chega ao service", async () => {
		for (const key of [null, "errada"]) {
			const { payload, headers } = form("regulamento-v3.md", "# x");
			const { "x-internal-key": _, ...semChave } = headers;
			const res = await fastify.inject({
				method: "POST",
				url: "/document",
				remoteAddress: `10.2.2.${key ? 2 : 1}`,
				payload,
				headers: key ? { ...semChave, "x-internal-key": key } : semChave,
			});
			expect(res.statusCode).toBe(401);
		}
		expect(service.upload).not.toHaveBeenCalled();
	});

	it("PATCH sem chave ou com chave errada é 401 e não chega ao service", async () => {
		for (const headers of [{}, { "x-internal-key": "errada" }]) {
			const res = await fastify.inject({
				method: "PATCH",
				url: `/document/${id}`,
				headers,
				payload: { active: false },
			});
			expect(res.statusCode).toBe(401);
		}
		expect(service.setActive).not.toHaveBeenCalled();
	});

	it("leitura continua pública (sem chave)", async () => {
		service.list.mockResolvedValue({
			data: [],
			meta: { total: 0, page: 1, limit: 20, totalPages: 0 },
		});
		service.getById.mockResolvedValue(row);
		expect((await fastify.inject({ url: "/document" })).statusCode).toBe(200);
		expect((await fastify.inject({ url: `/document/${id}` })).statusCode).toBe(
			200,
		);
	});
});
