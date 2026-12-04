import {
	asClass,
	asFunction,
	asValue,
	createContainer,
	InjectionMode,
} from "awilix";
import type { FastifyBaseLogger } from "fastify";
import { env } from "@/core/config/env.js";
import {
	assistantModels,
	noopAssistantModels,
} from "@/infra/assistant/assistant-models.js";
import {
	assistantAttachmentReader,
	noopAttachmentReader,
} from "@/infra/assistant/attachment-reader.js";
import {
	assistantClientMemory,
	noopClientMemory,
} from "@/infra/assistant/client-memory.js";
import {
	assistantIncidentSummarizer,
	noopIncidentSummarizer,
} from "@/infra/assistant/incident-summarizer.js";
import {
	assistantReindexNotifier,
	noopReindexNotifier,
} from "@/infra/assistant/reindex-notifier.js";
import { firebaseTokenVerifier } from "@/infra/auth/firebase.js";
import { CacheService } from "@/infra/cache/cache.service.js";
import { getRedis } from "@/infra/cache/client.js";
import { getDb } from "@/infra/db/client.js";
import { resendMailer } from "@/infra/mail/resend.js";
import {
	fileChecker,
	noopMalwareScanner,
} from "@/infra/security/file-checks.js";
import { r2Storage } from "@/infra/storage/r2.js";
import { AttachmentsController } from "@/modules/attachments/controllers/attachments.controller.js";
import { AttachmentsRepository } from "@/modules/attachments/repositories/attachments.repository.js";
import { AttachmentsService } from "@/modules/attachments/services/attachments.service.js";
import { ConversationsController } from "@/modules/conversations/controllers/conversations.controller.js";
import { ConversationsRepository } from "@/modules/conversations/repositories/conversations.repository.js";
import { ConversationsService } from "@/modules/conversations/services/conversations.service.js";
import { DocumentsController } from "@/modules/documents/controllers/documents.controller.js";
import { DocumentsRepository } from "@/modules/documents/repositories/documents.repository.js";
import {
	DocumentsService,
	extractPdfText,
} from "@/modules/documents/services/documents.service.js";
import { EvaluationsController } from "@/modules/evaluations/controllers/evaluations.controller.js";
import { EvaluationsRepository } from "@/modules/evaluations/repositories/evaluations.repository.js";
import { EvaluationsService } from "@/modules/evaluations/services/evaluations.service.js";
import { FaqDraftsController } from "@/modules/faq-drafts/controllers/faq-drafts.controller.js";
import { FaqDraftsRepository } from "@/modules/faq-drafts/repositories/faq-drafts.repository.js";
import { FaqDraftsService } from "@/modules/faq-drafts/services/faq-drafts.service.js";
import { HandoffsController } from "@/modules/handoffs/controllers/handoffs.controller.js";
import { HandoffsRepository } from "@/modules/handoffs/repositories/handoffs.repository.js";
import { HandoffsService } from "@/modules/handoffs/services/handoffs.service.js";
import { IncidentsController } from "@/modules/incidents/controllers/incidents.controller.js";
import { IncidentsRepository } from "@/modules/incidents/repositories/incidents.repository.js";
import { SecurityEventsRepository } from "@/modules/incidents/repositories/security-events.repository.js";
import { IncidentEnricher } from "@/modules/incidents/services/incident-enricher.js";
import { IncidentsService } from "@/modules/incidents/services/incidents.service.js";
import { InteractionsController } from "@/modules/interactions/controllers/interactions.controller.js";
import { InteractionsRepository } from "@/modules/interactions/repositories/interactions.repository.js";
import { InteractionsService } from "@/modules/interactions/services/interactions.service.js";
import { MeController } from "@/modules/me/controllers/me.controller.js";
import { MeRepository } from "@/modules/me/repositories/me.repository.js";
import { MeService } from "@/modules/me/services/me.service.js";
import { SettingsController } from "@/modules/settings/controllers/settings.controller.js";
import { SettingsRepository } from "@/modules/settings/repositories/settings.repository.js";
import { SettingsService } from "@/modules/settings/services/settings.service.js";

export const container = createContainer({
	injectionMode: InjectionMode.PROXY,
});

export function setupContainer(logger: FastifyBaseLogger) {
	container.register({
		// Infra
		logger: asValue(logger),
		db: asValue(getDb()),
		redis: asValue(getRedis()),
		cache: asClass(CacheService).singleton(),

		storage: asValue(
			env.R2_ENDPOINT &&
				env.R2_ACCESS_KEY_ID &&
				env.R2_SECRET_ACCESS_KEY &&
				env.R2_BUCKET
				? r2Storage({
						endpoint: env.R2_ENDPOINT,
						accessKeyId: env.R2_ACCESS_KEY_ID,
						secretAccessKey: env.R2_SECRET_ACCESS_KEY,
						bucket: env.R2_BUCKET,
					})
				: null,
		),

		reindexNotifier: asValue(
			env.ASSISTANT_URL && env.INTERNAL_API_KEY
				? assistantReindexNotifier({
						assistantUrl: env.ASSISTANT_URL,
						internalKey: env.INTERNAL_API_KEY,
						logger,
					})
				: noopReindexNotifier,
		),

		// Configuração do assistente: allowlist dele (GET /models) e aviso de mudança
		assistantModels: asValue(
			env.ASSISTANT_URL && env.INTERNAL_API_KEY
				? assistantModels({
						assistantUrl: env.ASSISTANT_URL,
						internalKey: env.INTERNAL_API_KEY,
						logger,
					})
				: noopAssistantModels,
		),

		// Login: null sem as credenciais do Firebase (ações da equipe respondem 503, nunca liberam)
		tokenVerifier: asValue(
			env.FIREBASE_PROJECT_ID &&
				env.FIREBASE_CLIENT_EMAIL &&
				env.FIREBASE_PRIVATE_KEY
				? firebaseTokenVerifier(
						{
							projectId: env.FIREBASE_PROJECT_ID,
							clientEmail: env.FIREBASE_CLIENT_EMAIL,
							privateKey: env.FIREBASE_PRIVATE_KEY,
						},
						env.FIREBASE_ADMIN_CLAIM,
					)
				: null,
		),
		pdfText: asValue(extractPdfText),

		malwareScanner: asValue(noopMalwareScanner),
		fileChecker: asFunction(fileChecker).singleton(),

		// Incidente: resumo pelo assistente e alerta por e-mail, em segundo plano
		// Leitura dos arquivos do visitante pelo assistente (Claude), em segundo plano
		attachmentReader: asValue(
			env.ASSISTANT_URL && env.INTERNAL_API_KEY
				? assistantAttachmentReader({
						assistantUrl: env.ASSISTANT_URL,
						internalKey: env.INTERNAL_API_KEY,
						logger,
					})
				: noopAttachmentReader,
		),
		// Memórias da pessoa (Qdrant do assistente): listar e apagar pelo uid
		clientMemory: asValue(
			env.ASSISTANT_URL && env.INTERNAL_API_KEY
				? assistantClientMemory({
						assistantUrl: env.ASSISTANT_URL,
						internalKey: env.INTERNAL_API_KEY,
						logger,
					})
				: noopClientMemory,
		),
		incidentSummarizer: asValue(
			env.ASSISTANT_URL && env.INTERNAL_API_KEY
				? assistantIncidentSummarizer({
						assistantUrl: env.ASSISTANT_URL,
						internalKey: env.INTERNAL_API_KEY,
						logger,
					})
				: noopIncidentSummarizer,
		),
		mailer: asValue(
			resendMailer({
				apiKey: env.RESEND_API_KEY,
				from: env.ALERT_EMAIL_FROM,
				logger,
			}),
		),
		alertEmailTo: asValue(env.ALERT_EMAIL_TO),
		incidentEnricher: asClass(IncidentEnricher).singleton(),

		// Repositories
		interactionsRepository: asClass(InteractionsRepository).singleton(),
		documentsRepository: asClass(DocumentsRepository).singleton(),
		handoffsRepository: asClass(HandoffsRepository).singleton(),
		attachmentsRepository: asClass(AttachmentsRepository).singleton(),
		evaluationsRepository: asClass(EvaluationsRepository).singleton(),
		securityEventsRepository: asClass(SecurityEventsRepository).singleton(),
		incidentsRepository: asClass(IncidentsRepository).singleton(),
		conversationsRepository: asClass(ConversationsRepository).singleton(),
		meRepository: asClass(MeRepository).singleton(),
		settingsRepository: asClass(SettingsRepository).singleton(),
		faqDraftsRepository: asClass(FaqDraftsRepository).singleton(),

		// Services
		interactionsService: asClass(InteractionsService).singleton(),
		documentsService: asClass(DocumentsService).singleton(),
		handoffsService: asClass(HandoffsService).singleton(),
		attachmentsService: asClass(AttachmentsService).singleton(),
		evaluationsService: asClass(EvaluationsService).singleton(),
		incidentsService: asClass(IncidentsService).singleton(),
		conversationsService: asClass(ConversationsService).singleton(),
		meService: asClass(MeService).singleton(),
		settingsService: asClass(SettingsService).singleton(),
		faqDraftsService: asClass(FaqDraftsService).singleton(),

		// Controllers
		interactionsController: asClass(InteractionsController).singleton(),
		documentsController: asClass(DocumentsController).singleton(),
		handoffsController: asClass(HandoffsController).singleton(),
		attachmentsController: asClass(AttachmentsController).singleton(),
		evaluationsController: asClass(EvaluationsController).singleton(),
		incidentsController: asClass(IncidentsController).singleton(),
		conversationsController: asClass(ConversationsController).singleton(),
		meController: asClass(MeController).singleton(),
		settingsController: asClass(SettingsController).singleton(),
		faqDraftsController: asClass(FaqDraftsController).singleton(),
	});

	return container;
}
