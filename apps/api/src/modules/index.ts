import type { FastifyInstance } from "fastify";
import { attachmentsRoutes } from "./attachments/routes/index.js";
import { conversationsRoutes } from "./conversations/routes/index.js";
import { documentsRoutes } from "./documents/routes/index.js";
import { evaluationsRoutes } from "./evaluations/routes/index.js";
import { faqDraftsRoutes } from "./faq-drafts/routes/index.js";
import { handoffsRoutes } from "./handoffs/routes/index.js";
import { incidentsRoutes } from "./incidents/routes/index.js";
import { interactionsRoutes } from "./interactions/routes/index.js";
import { memoryConsentRoutes, meRoutes } from "./me/routes/index.js";
import { settingsRoutes } from "./settings/routes/index.js";

/**
 * Este plugin centraliza o registro de todos os módulos da aplicação.
 * Ao adicionar um novo módulo via scaffolding, basta registrar a rota aqui.
 */
export async function appModules(fastify: FastifyInstance) {
	await fastify.register(interactionsRoutes, { prefix: "/interaction" });
	await fastify.register(handoffsRoutes, { prefix: "/handoff" });
	await fastify.register(documentsRoutes, { prefix: "/document" });
	await fastify.register(faqDraftsRoutes, { prefix: "/faq-draft" });
	await fastify.register(evaluationsRoutes, { prefix: "/evaluation" });
	await fastify.register(incidentsRoutes, { prefix: "/incident" });
	await fastify.register(conversationsRoutes, { prefix: "/conversation" });
	await fastify.register(meRoutes, { prefix: "/me" });
	await fastify.register(memoryConsentRoutes, { prefix: "/memory-consent" });
	await fastify.register(settingsRoutes, { prefix: "/settings" });
	// Caminhos completos (/handoff/:id/attachment, /attachment/:id/download)
	await fastify.register(attachmentsRoutes);
}
