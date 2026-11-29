import type { FastifyInstance } from "fastify";
import { attachmentsRoutes } from "./attachments/routes/index.js";
import { conversationsRoutes } from "./conversations/routes/index.js";
import { documentsRoutes } from "./documents/routes/index.js";
import { evaluationsRoutes } from "./evaluations/routes/index.js";
import { handoffsRoutes } from "./handoffs/routes/index.js";
import { incidentsRoutes } from "./incidents/routes/index.js";
import { interactionsRoutes } from "./interactions/routes/index.js";

/**
 * Este plugin centraliza o registro de todos os módulos da aplicação.
 * Ao adicionar um novo módulo via scaffolding, basta registrar a rota aqui.
 */
export async function appModules(fastify: FastifyInstance) {
	await fastify.register(interactionsRoutes, { prefix: "/interactions" });
	await fastify.register(handoffsRoutes, { prefix: "/handoffs" });
	await fastify.register(documentsRoutes, { prefix: "/documents" });
	await fastify.register(evaluationsRoutes, { prefix: "/evaluations" });
	await fastify.register(incidentsRoutes, { prefix: "/incidents" });
	await fastify.register(conversationsRoutes, { prefix: "/conversations" });
	// Caminhos completos (/handoffs/:id/attachments, /attachments/:id/download)
	await fastify.register(attachmentsRoutes);
}
