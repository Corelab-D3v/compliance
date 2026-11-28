import swagger from "@fastify/swagger";
import scalarApiReference from "@scalar/fastify-api-reference";
import fp from "fastify-plugin";
import { jsonSchemaTransform } from "fastify-type-provider-zod";

export default fp(async (fastify) => {
	await fastify.register(swagger, {
		openapi: {
			info: {
				title: "API",
				description: "API Documentation",
				version: "1.0.0",
			},
			components: {
				securitySchemes: {
					bearerAuth: {
						type: "http",
						scheme: "bearer",
						bearerFormat: "JWT",
					},
				},
			},
			security: [{ bearerAuth: [] }],
		},
		transform: jsonSchemaTransform,
	});

	await fastify.register(scalarApiReference, {
		routePrefix: "/docs",
		configuration: {
			spec: {
				content: () => fastify.swagger(),
			},
		},
	});
});
