import { asValue } from "awilix";
import Fastify, { type FastifyInstance } from "fastify";
import {
	serializerCompiler,
	validatorCompiler,
} from "fastify-type-provider-zod";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { container } from "@/core/di/container.js";
import errorHandlerPlugin from "@/infra/plugins/error-handler.plugin.js";
import swaggerPlugin from "@/infra/plugins/swagger.plugin.js";
import { UsersController } from "@/modules/users/controllers/users.controller.js";
import type { IUsersService } from "@/modules/users/interfaces/users.service.interface.js";
import { usersRoutes } from "./index.js";

// Rotas reais (schemas zod) com o service mockado: cobre validação, coerção e serialização.
describe("Users routes com Zod", () => {
	let fastify: FastifyInstance;
	const id = "0b6f3a52-6a3f-4f1e-9d0e-2f3a1c7b9e11";
	const createdAt = new Date("2026-11-28T12:00:00.000Z");
	const service = {
		list: vi.fn(),
		getById: vi.fn(),
		create: vi.fn(),
		update: vi.fn(),
		remove: vi.fn(),
	};

	beforeEach(async () => {
		vi.resetAllMocks();
		container.register({
			usersController: asValue(
				new UsersController({
					usersService: service as unknown as IUsersService,
				}),
			),
		});
		fastify = Fastify();
		fastify.setValidatorCompiler(validatorCompiler);
		fastify.setSerializerCompiler(serializerCompiler);
		await fastify.register(swaggerPlugin);
		await fastify.register(errorHandlerPlugin);
		await fastify.register(usersRoutes, { prefix: "/users" });
		await fastify.ready();
	});

	afterEach(async () => {
		await fastify.close();
	});

	it("converte a query string em número e aplica os defaults", async () => {
		service.list.mockResolvedValue({
			data: [],
			meta: { total: 0, page: 2, limit: 20, totalPages: 0 },
		});
		const res = await fastify.inject({ url: "/users?page=2" });
		expect(res.statusCode).toBe(200);
		expect(service.list).toHaveBeenCalledWith({ page: 2, limit: 20 });
	});

	it("serializa Date do banco e string ISO do cache", async () => {
		const user = { id, email: "a@b.co", name: "Ana", createdAt };
		service.getById.mockResolvedValueOnce({ ...user, updatedAt: createdAt });
		const fromDb = await fastify.inject({ url: `/users/${id}` });
		expect(fromDb.statusCode).toBe(200);
		expect(fromDb.json().createdAt).toBe("2026-11-28T12:00:00.000Z");

		service.getById.mockResolvedValueOnce({
			...user,
			createdAt: createdAt.toISOString(),
			updatedAt: createdAt.toISOString(),
		});
		const fromCache = await fastify.inject({ url: `/users/${id}` });
		expect(fromCache.statusCode).toBe(200);
	});

	it("rejeita body inválido com 400 VALIDATION_ERROR", async () => {
		const res = await fastify.inject({
			method: "POST",
			url: "/users",
			payload: { email: "não-é-email", name: "A" },
		});
		expect(res.statusCode).toBe(400);
		expect(res.json().error).toBe("VALIDATION_ERROR");
		expect(service.create).not.toHaveBeenCalled();
	});

	it("rejeita id que não é uuid", async () => {
		const res = await fastify.inject({ url: "/users/123" });
		expect(res.statusCode).toBe(400);
	});

	it("responde 204 sem corpo no delete", async () => {
		service.remove.mockResolvedValue(undefined);
		const res = await fastify.inject({ method: "DELETE", url: `/users/${id}` });
		expect(res.statusCode).toBe(204);
		expect(res.body).toBe("");
	});

	it("gera o OpenAPI a partir dos schemas zod", () => {
		const spec = fastify.swagger() as {
			paths: Record<string, Record<string, unknown>>;
		};
		expect(spec.paths["/users/{id}"]).toBeDefined();
		expect(JSON.stringify(spec.paths["/users/"])).toContain("email");
	});
});
