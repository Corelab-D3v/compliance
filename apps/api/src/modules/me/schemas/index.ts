import { z } from "zod";
import { AttachmentExtractionSchema } from "@/modules/attachments/schemas/index.js";
import {
	HandoffDecisionSchema,
	HandoffStatusSchema,
} from "@/modules/handoffs/schemas/index.js";
import { InteractionSchema } from "@/modules/interactions/schemas/index.js";
import { DateTimeSchema, UuidSchema } from "@/shared/schemas/common.js";

/** Um fato que a pessoa contou e a Lina guardou (texto curto e mascarado, nunca da resposta nem de arquivo). */
export const MemoryItemSchema = z.object({
	/** Fixo por pessoa + chave: o fato novo da mesma chave substitui o anterior. */
	id: UuidSchema,
	/** Tipo do fato (perfil_investidor, aporte_pretendido, objetivo, prazo, preferencia_tom, idioma, situacao_*). */
	key: z.string().max(40),
	text: z.string(),
	createdAt: DateTimeSchema,
	conversationId: UuidSchema.nullable(),
});

export const MeMemorySchema = z.object({
	/** "Lembrar das minhas conversas" ligado (padrão ligado). */
	enabled: z.boolean(),
	/** Mais recentes primeiro; vazio com a memória desligada. */
	items: z.array(MemoryItemSchema),
});
export const MemorySettingBodySchema = z.object({ enabled: z.boolean() });
export const MemoryParamsSchema = z.object({ id: UuidSchema });
export const MemoryDeletedSchema = z.object({ deleted: z.number().int() });
export const MemoryConsentParamsSchema = z.object({
	uid: z.string().min(1).max(128),
});
export const MemoryConsentSchema = z.object({ enabled: z.boolean() });

/** Tudo o que a API guarda ligado ao uid (LGPD, direito de acesso). O e-mail fica no Firebase. */
export const MeExportSchema = z.object({
	uid: z.string(),
	exportedAt: DateTimeSchema,
	/** As perguntas, respostas e fontes, com o IP completo (é o dado do próprio titular). */
	interactions: z.array(InteractionSchema),
	/** Encaminhamentos abertos a partir dessas perguntas. */
	handoffs: z.array(
		z.object({
			id: UuidSchema,
			interactionId: UuidSchema,
			status: HandoffStatusSchema,
			resolution: z.string().nullable(),
			decision: HandoffDecisionSchema.nullable(),
			resolvedAt: DateTimeSchema.nullable(),
			createdAt: DateTimeSchema,
		}),
	),
	/** Arquivos das conversas e dos encaminhamentos dele (metadados e o que a Lina leu; o conteúdo fica no R2). */
	files: z.array(
		z.object({
			id: UuidSchema,
			conversationId: UuidSchema.nullable(),
			handoffId: UuidSchema.nullable(),
			filename: z.string(),
			mime: z.string(),
			sizeBytes: z.number().int(),
			extraction: AttachmentExtractionSchema.nullable(),
			createdAt: DateTimeSchema,
		}),
	),
	/** "Lembrar das minhas conversas" e o que a Lina guardou (no Qdrant do assistente). */
	memoryEnabled: z.boolean(),
	memories: z.array(MemoryItemSchema),
});

export const MeDeletedSchema = z.object({
	/** Perguntas apagadas (os encaminhamentos delas vão junto). */
	interactions: z.number().int(),
	/** Arquivos apagados do R2 e do banco. */
	files: z.number().int(),
	/** Memórias apagadas do assistente. */
	memories: z.number().int(),
});

export type MeExport = z.infer<typeof MeExportSchema>;
export type MeDeleted = z.infer<typeof MeDeletedSchema>;
export type MemoryItem = z.infer<typeof MemoryItemSchema>;
export type MeMemory = z.infer<typeof MeMemorySchema>;
export type MemorySettingBody = z.infer<typeof MemorySettingBodySchema>;
export type MemoryParams = z.infer<typeof MemoryParamsSchema>;
export type MemoryConsentParams = z.infer<typeof MemoryConsentParamsSchema>;
