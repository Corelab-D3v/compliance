import swagger from "@fastify/swagger";
import scalarApiReference from "@scalar/fastify-api-reference";
import fp from "fastify-plugin";
import { jsonSchemaTransform } from "fastify-type-provider-zod";

export default fp(async (fastify) => {
	await fastify.register(swagger, {
		openapi: {
			info: {
				title: "Assistente de compliance",
				description:
					"Assistente RAG: respostas citadas a partir dos documentos fictícios do cenário",
				version: "1.0.0",
			},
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
