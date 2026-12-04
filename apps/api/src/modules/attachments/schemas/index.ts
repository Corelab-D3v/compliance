import { z } from "zod";
import { DateTimeSchema, UuidSchema } from "@/shared/schemas/common.js";

const Money = z.object({
	descricao: z.string().max(160),
	valor: z.number().finite().nonnegative(),
	moeda: z.string().max(8),
});

/**
 * O que o assistente leu de um arquivo do visitante (mesmo formato de `POST /attachment-extraction`
 * no assistente). Dado do cliente, nunca decisão: a conferência é da equipe.
 */
export const ExtractionDataSchema = z.object({
	tipoDocumento: z.enum([
		"ficha_cadastral",
		"comprovante_endereco",
		"declaracao_origem",
		"comprovante_renda",
		"declaracao_financeira",
		"outro",
	]),
	campos: z.object({
		nome: z.string().max(160).nullish(),
		documentoIdentificador: z.string().max(60).nullish(),
		endereco: z.string().max(240).nullish(),
		valores: z.array(Money).max(24).nullish(),
		parcelasSemEvidencia: z.array(Money).max(6).nullish(),
		datas: z
			.array(
				z.object({ descricao: z.string().max(160), data: z.string().max(40) }),
			)
			.max(8)
			.nullish(),
		pep: z.boolean().nullish(),
	}),
	legivel: z.boolean(),
	alertas: z
		.array(
			z.enum([
				"instrucao_suspeita",
				"dados_incompletos",
				"possivel_adulteracao",
				"valores_truncados",
			]),
		)
		.max(4),
	/** Só em "outro": o que é o material, sem dados pessoais. */
	resumo: z.string().max(240).nullish(),
});

export const AttachmentExtractionSchema = z.object({
	/** pendente: lendo agora (ou a leitura caiu num reinício); indisponivel: sem leitura (falha, sem chave). */
	status: z.enum(["pendente", "lido", "ilegivel", "indisponivel"]),
	data: ExtractionDataSchema.nullable(),
});

export const AttachmentSchema = z.object({
	id: UuidSchema,
	// Exatamente um dos dois: anexo do encaminhamento (analista) ou arquivo da conversa (visitante)
	handoffId: UuidSchema.nullable(),
	conversationId: UuidSchema.nullable(),
	filename: z.string(),
	mime: z.string(),
	sizeBytes: z.number().int(),
	/** Só nos arquivos do visitante (que só saem com a chave interna); null nos da equipe. */
	extraction: AttachmentExtractionSchema.nullable(),
	createdAt: DateTimeSchema,
});

export const AttachmentListSchema = z.object({
	data: z.array(AttachmentSchema),
});

export const EndConversationSchema = z.object({
	deleted: z.number().int(),
	keptForHandoff: z.number().int(),
	pending: z.number().int(),
	deletedFiles: z.array(z.string()),
	keptFiles: z.array(z.string()),
});

export const AttachmentParamsSchema = z.object({ id: UuidSchema });

export type ExtractionData = z.infer<typeof ExtractionDataSchema>;
export type AttachmentExtraction = z.infer<typeof AttachmentExtractionSchema>;
export type AttachmentParams = z.infer<typeof AttachmentParamsSchema>;
