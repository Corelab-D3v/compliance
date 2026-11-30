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
import { AppError, NotFoundError } from "@/core/errors/index.js";
import errorHandlerPlugin from "@/infra/plugins/error-handler.plugin.js";
import { AttachmentsController } from "@/modules/attachments/controllers/attachments.controller.js";
import type { IAttachmentsService } from "@/modules/attachments/interfaces/attachments.service.interface.js";
import { attachmentsRoutes } from "./index.js";

const handoffId = "0b6f3a52-6a3f-4f1e-9d0e-2f3a1c7b9e11";
const id = "1c7f4b63-7b4f-4f2e-8e1f-3f4b2d8c0f22";
const row = {
	id,
	handoffId,
	conversationId: null,
	filename: "print.png",
	mime: "image/png",
	sizeBytes: 120,
	sha256: "a".repeat(64),
	r2Key: "attachments/x.png",
	uploadedIp: "10.0.0.1",
	createdAt: new Date("2026-11-28T12:00:00Z"),
};

const form = (filename: string, content: string) => {
	const boundary = "----b";
	return {
		payload: `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${filename}"\r\nContent-Type: application/octet-stream\r\n\r\n${content}\r\n--${boundary}--\r\n`,
		headers: { "content-type": `multipart/form-data; boundary=${boundary}` },
	};
};

describe("attachments routes", () => {
	let fastify: FastifyInstance;
	const service = {
		upload: vi.fn(),
		uploadToConversation: vi.fn(),
		endConversation: vi.fn(),
		list: vi.fn(),
		downloadUrl: vi.fn(),
	};

	beforeAll(async () => {
		container.register({
			attachmentsController: asValue(
				new AttachmentsController({
					attachmentsService: service as unknown as IAttachmentsService,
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
		await fastify.register(attachmentsRoutes);
		await fastify.ready();
	});
	afterAll(() => fastify.close());
	beforeEach(() => vi.resetAllMocks());

	it("upload multipart devolve 201 e repassa encaminhamento, nome, conteúdo e IP", async () => {
		service.upload.mockResolvedValue(row);
		const res = await fastify.inject({
			method: "POST",
			url: `/handoff/${handoffId}/attachment`,
			remoteAddress: "10.1.1.1",
			...form("print.png", "x"),
		});
		expect(res.statusCode).toBe(201);
		expect(res.json()).toEqual({
			id,
			handoffId,
			conversationId: null,
			filename: "print.png",
			mime: "image/png",
			sizeBytes: 120,
			createdAt: "2026-11-28T12:00:00.000Z",
		});
		const arg = service.upload.mock.calls[0][0];
		expect(arg).toMatchObject({
			handoffId,
			filename: "print.png",
			ip: "10.1.1.1",
		});
		expect(arg.buffer.toString()).toBe("x");
	});

	it("sem arquivo é 400", async () => {
		const res = await fastify.inject({
			method: "POST",
			url: `/handoff/${handoffId}/attachment`,
			remoteAddress: "10.1.1.2",
			payload: "--b--\r\n",
			headers: { "content-type": "multipart/form-data; boundary=b" },
		});
		expect(res.statusCode).toBe(400);
	});

	it("encaminhamento inexistente é 404", async () => {
		service.upload.mockRejectedValue(new NotFoundError("Handoff", handoffId));
		const res = await fastify.inject({
			method: "POST",
			url: `/handoff/${handoffId}/attachment`,
			remoteAddress: "10.1.1.3",
			...form("print.png", "x"),
		});
		expect(res.statusCode).toBe(404);
	});

	it("6º upload no mesmo minuto do mesmo IP é 429", async () => {
		service.upload.mockResolvedValue(row);
		const codes: number[] = [];
		for (let i = 0; i < 6; i++)
			codes.push(
				(
					await fastify.inject({
						method: "POST",
						url: `/handoff/${handoffId}/attachment`,
						remoteAddress: "10.9.9.9",
						...form("print.png", "x"),
					})
				).statusCode,
			);
		expect(codes.slice(0, 5)).toEqual([201, 201, 201, 201, 201]);
		expect(codes[5]).toBe(429);
	});

	it("GET /handoff/:id/attachment lista", async () => {
		service.list.mockResolvedValue([row]);
		const res = await fastify.inject({
			url: `/handoff/${handoffId}/attachment`,
		});
		expect(res.statusCode).toBe(200);
		expect(res.json().data).toHaveLength(1);
		expect(res.json().data[0].r2Key).toBeUndefined();
		expect(service.list).toHaveBeenCalledWith(handoffId);
	});

	it("visitante envia arquivo na conversa: 201 com conversationId e IP repassado", async () => {
		service.uploadToConversation.mockResolvedValue({
			...row,
			handoffId: null,
			conversationId: handoffId,
		});
		const res = await fastify.inject({
			method: "POST",
			url: `/conversation/${handoffId}/attachment`,
			remoteAddress: "10.2.2.2",
			...form("extrato.pdf", "x"),
		});
		expect(res.statusCode).toBe(201);
		expect(res.json()).toMatchObject({
			handoffId: null,
			conversationId: handoffId,
		});
		expect(res.json().uploadedIp).toBeUndefined();
		expect(service.uploadToConversation.mock.calls[0][0]).toMatchObject({
			conversationId: handoffId,
			filename: "extrato.pdf",
			ip: "10.2.2.2",
		});
	});

	it("conversa encerrada ou no limite é 409 com o código", async () => {
		service.uploadToConversation.mockRejectedValue(
			new AppError("Conversa encerrada", 409, "CONVERSATION_ENDED"),
		);
		const res = await fastify.inject({
			method: "POST",
			url: `/conversation/${handoffId}/attachment`,
			remoteAddress: "10.2.2.3",
			...form("print.png", "x"),
		});
		expect(res.statusCode).toBe(409);
		expect(res.json().error).toBe("CONVERSATION_ENDED");
	});

	it("POST /conversation/:id/end devolve o resumo da exclusão", async () => {
		service.endConversation.mockResolvedValue({
			deleted: 2,
			keptForHandoff: 0,
			pending: 0,
		});
		const res = await fastify.inject({
			method: "POST",
			url: `/conversation/${handoffId}/end`,
		});
		expect(res.statusCode).toBe(200);
		expect(res.json()).toEqual({ deleted: 2, keptForHandoff: 0, pending: 0 });
		expect(service.endConversation).toHaveBeenCalledWith(handoffId);
	});

	it("download redireciona para a URL assinada", async () => {
		service.downloadUrl.mockResolvedValue("https://r2.example/signed");
		const res = await fastify.inject({ url: `/attachment/${id}/download` });
		expect(res.statusCode).toBe(302);
		expect(res.headers.location).toBe("https://r2.example/signed");
		expect(service.downloadUrl).toHaveBeenCalledWith(id);
	});

	it("id inválido é 400", async () => {
		for (const url of [
			"/handoff/nao-e-uuid/attachment",
			"/attachment/nao-e-uuid/download",
		])
			expect((await fastify.inject({ url })).statusCode).toBe(400);
		const res = await fastify.inject({
			method: "POST",
			url: "/handoff/nao-e-uuid/attachment",
			remoteAddress: "10.1.1.4",
			...form("print.png", "x"),
		});
		expect(res.statusCode).toBe(400);
		expect(service.upload).not.toHaveBeenCalled();
	});
});
